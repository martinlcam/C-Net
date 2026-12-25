import { randomUUID } from "node:crypto"
import type { AuthenticatedUser } from "@cnet/core"
import { isSuperuser } from "@cnet/core/access/allowlist"
import { cookieValues } from "@cnet/core/access/session-cookie"
import { findPack } from "@cnet/core/jackbox/packs"
import {
  type AgentState,
  buildCommand,
  JACKBOX_CMD_CHANNEL,
  JACKBOX_TIMING,
  type JackboxVerb,
  parseReply,
} from "@cnet/core/jackbox/protocol"
import {
  SEAT_COOKIE,
  SEAT_TIMING,
  type SeatClaims,
  type SeatRole,
  SHELF_COOKIE,
  type ShelfClaims,
  shelfDisplayName,
  signSeatToken,
  verifySeatToken,
  verifyShelfToken,
} from "@cnet/core/jackbox/seat"
import { HttpError } from "../middleware/error.middleware"
import type { JackboxConfig } from "./config"
import type { JackboxLock, JackboxStore, SessionRecord, StoredState } from "./store"
import { watchdog } from "./watchdog"

/** Spelt out rather than derived from AGENT_STATES, because tsoa cannot resolve the derivation. */
export type ShelfState =
  | "idle"
  | "starting"
  | "running"
  | "stopping"
  | "resetting"
  | "error"
  | "offline"

export type JackboxStatus = {
  state: ShelfState
  /** The pack loaded or loading, by id. */
  pack: string | null
  /** The display name of whoever started it; never an email. */
  owner: string | null
  youAreOwner: boolean
  seated: boolean
  seatsUsed: number
  cap: number
  canStart: boolean
  canStop: boolean
  /** The superuser's kick and recheck. */
  canModerate: boolean
  /** Who holds a seat; sent to the superuser only, for kicking. */
  seatHolders?: string[]
  /** Who was kicked from this session; sent to the superuser only, to undo it. */
  kicked?: string[]
  /** The agent's own short error, when it reports one. */
  error: string | null
  /** The packs installed on the machine, by id. */
  packs: string[]
}

export type AuthzResult = { status: 204; role: SeatRole } | { status: 401 | 403 }

/** A seat cookie to set on the stream host, or a refusal. */
export type SeatExchangeResult = { status: 204; cookie: string } | { status: 403 }

/** A shelf session cookie to set on the shelf host, or a refusal. */
export type ClaimResult = { status: 303; cookie: string } | { status: 403 }

/** Who a shelf session cookie signs in, and the main sign-in it came from. */
export type ShelfSession = { user: AuthenticatedUser; signIn: SignIn }

/** What /jackbox/join answers: the seat, and a one-time ticket for the stream host. */
export type JoinResult = { seated: true; refreshMs: number; ticket: string }

/** The sign-in a request came with, as far as revoking it goes. */
export type SignIn = { sid?: string; iat?: number }

type Publisher = (channel: string, message: string) => Promise<unknown>

/**
 * Throws if the sign-in a seat came from no longer holds: the email is off the allowlist, or
 * the sign-in was revoked. An HttpError 503 means it cannot be told (revocations not loaded).
 */
export type SeatGuard = (seat: Pick<SeatClaims, "email" | "asid" | "aiat">) => void

const emailOf = (user: AuthenticatedUser) => user.email.trim().toLowerCase()

/** What the shelf shows, from the lock and the agent's last word. */
export function shelfState(lock: JackboxLock | null, agent: StoredState | null): ShelfState {
  if (!agent) return "offline"
  if (lock?.stopping) {
    if (agent.state === "stopping" || agent.state === "resetting") return agent.state
    return agent.state === "idle" ? "idle" : "stopping"
  }
  if (lock) {
    if (agent.sid !== lock.sid) return "starting"
    return agent.state === "idle" ? "starting" : agent.state
  }
  // A session the agent runs with no lock is being stopped by the watchdog.
  if (agent.state === "running" || agent.state === "starting") return "stopping"
  return agent.state
}

/**
 * Whether an idle report ends a stopping session. The agent has no acknowledgement field, so an
 * idle heartbeat it sent before it read Stop (or Start) could arrive after. Idle counts once the
 * agent has been seen stopping this session, or once Stop is old enough that no heartbeat from
 * before it can still be in flight. A start the agent read after that is a session with no lock,
 * which the watchdog stops.
 */
export function stopFinished(lock: JackboxLock, now: number): boolean {
  return !!lock.stopSeen || now - (lock.stopAt ?? 0) >= STOP_GRACE_MS
}

const STOP_GRACE_MS = 15_000

/**
 * Per-user limits on the routes that do something, per minute. Start, Stop and Restart each
 * roll the game VM back, so a few a minute is plenty; join is renewed every 20 s per open tab.
 * Every attempt counts, refused or not.
 */
export const RATE_LIMITS = {
  start: 4,
  stop: 4,
  restart: 4,
  join: 20,
  moderate: 20,
  handoff: 10,
} as const
const RATE_WINDOW_MS = 60_000

/** A heartbeat (10 s) plus Selkies noticing a closed socket: the page count is current by then. */
const RECHECK_SETTLE_MS = 15_000

/**
 * Whether a heartbeat for a session with no lock is the session the API started, so it is
 * adopted rather than stopped: the lock lapses 90 s after the last heartbeat the API handled,
 * so an API (or API-to-Redis) outage longer than that would otherwise end the game.
 */
export function adoptable(
  record: SessionRecord | null,
  reply: { sid: string | null; state: AgentState; pack: string | null },
  now: number
): record is SessionRecord {
  if (!record || !reply.sid || record.sid !== reply.sid) return false
  if (reply.state !== "running" && reply.state !== "starting") return false
  if (reply.pack !== null && reply.pack !== record.pack) return false
  return now - record.startedAt < JACKBOX_TIMING.maxSessionMs
}

export class JackboxService {
  private lastOrphanStop = 0

  constructor(
    private readonly config: JackboxConfig,
    private readonly store: JackboxStore,
    private readonly publish: Publisher,
    private readonly guard: SeatGuard,
    private readonly clock: () => number = Date.now
  ) {}

  async status(user: AuthenticatedUser): Promise<JackboxStatus> {
    const now = this.clock()
    const email = emailOf(user)
    const superuser = isSuperuser(email)
    const [lock, agent, cap, seatsUsed, seatedUntil] = await Promise.all([
      this.store.getLock(),
      this.store.getState(),
      this.store.getCap(this.config.defaultCap),
      this.store.seatsUsed(now),
      this.store.seatedUntil(email),
    ])
    const state = shelfState(lock, agent)
    const youAreOwner = lock?.owner === email
    const status: JackboxStatus = {
      state,
      pack: lock?.pack ?? null,
      owner: lock?.ownerName ?? null,
      youAreOwner,
      seated: !!lock && !lock.stopping && seatedUntil !== null && seatedUntil > now,
      seatsUsed,
      cap,
      canStart: !lock && (state === "idle" || state === "error"),
      canStop:
        (!!lock && !lock.stopping && (youAreOwner || superuser)) ||
        (!lock && superuser && state === "error"),
      canModerate: superuser,
      error: agent?.state === "error" ? (agent.err ?? "The machine reported an error.") : null,
      packs: [...this.config.packs],
    }
    if (superuser) {
      status.seatHolders = await this.store.seatHolders(now)
      status.kicked = await this.store.kickedEmails()
    }
    return status
  }

  async start(user: AuthenticatedUser, packId: string): Promise<JackboxStatus> {
    await this.limit("start", user)
    const pack = findPack(packId)
    if (!pack || !this.config.packs.has(pack.id))
      throw new HttpError(422, "That pack is not on the machine.")
    const agent = await this.store.getState()
    if (!agent) throw new HttpError(409, "The game machine is offline.")
    if (agent.state !== "idle" && agent.state !== "error") {
      throw new HttpError(409, "The game machine is busy. Try again in a minute.")
    }
    const now = this.clock()
    const email = emailOf(user)
    const lock: JackboxLock = {
      owner: email,
      ownerName: user.name?.trim() || email.split("@")[0],
      pack: pack.id,
      sid: randomUUID(),
      startedAt: now,
    }
    if (!(await this.store.takeLock(lock)))
      throw new HttpError(409, "Someone has just started a pack.")
    await this.store.clearSeats()
    await this.store.setSessionRecord(lock)
    await this.store.join(email, email, await this.store.getCap(this.config.defaultCap), now)
    await this.send("start", { pack: pack.id, sid: lock.sid })
    return this.status(user)
  }

  async stop(user: AuthenticatedUser): Promise<JackboxStatus> {
    await this.limit("stop", user)
    const lock = await this.store.getLock()
    const email = emailOf(user)
    if (!lock) {
      // Only the superuser can clear a machine left in error with no session.
      const agent = await this.store.getState()
      if (!isSuperuser(email) || agent?.state !== "error")
        throw new HttpError(409, "Nothing is running.")
      await this.store.clearSessionRecord()
      await this.send("stop", { sid: agent.sid ?? undefined })
      return this.status(user)
    }
    if (lock.owner !== email && !isSuperuser(email)) {
      throw new HttpError(403, "Only whoever started it, or Martin, can stop it.")
    }
    await this.stopSession(lock)
    return this.status(user)
  }

  async restart(user: AuthenticatedUser): Promise<JackboxStatus> {
    await this.limit("restart", user)
    const lock = await this.store.getLock()
    const email = emailOf(user)
    if (!lock || lock.stopping) throw new HttpError(409, "Nothing is running.")
    if (lock.owner !== email && !isSuperuser(email)) {
      throw new HttpError(403, "Only whoever started it, or Martin, can restart it.")
    }
    await this.store.updateLock(lock.sid, {}, JACKBOX_TIMING.lockStartMs)
    await this.send("restart", { pack: lock.pack, sid: lock.sid })
    return this.status(user)
  }

  /**
   * Take or renew a seat, and get a ticket the shelf hands to the stream host for its seat
   * cookie. Each renewal brings a new ticket, so the seat cookie is renewed with the seat.
   */
  async join(user: AuthenticatedUser, signIn: SignIn = {}): Promise<JoinResult> {
    await this.limit("join", user)
    const lock = await this.store.getLock()
    if (!lock || lock.stopping) throw new HttpError(409, "Nothing is running.")
    const cap = await this.store.getCap(this.config.defaultCap)
    const email = emailOf(user)
    const now = this.clock()
    const joined = await this.store.join(email, lock.owner, cap, now)
    if (joined === -1) throw new HttpError(403, "You were removed from this game.")
    if (joined === 0) throw new HttpError(409, "full")
    const ticket = signSeatToken(this.config.seatSecret, {
      typ: "ticket",
      gsid: lock.sid,
      email,
      role: lock.owner === email ? "controller" : "viewer",
      asid: signIn.sid ?? null,
      aiat: signIn.iat ?? null,
      exp: now + SEAT_TIMING.ticketMs,
      jti: randomUUID(),
    })
    return { seated: true, refreshMs: JACKBOX_TIMING.joinRefreshMs, ticket }
  }

  /** The origins and the shelf URL the hand-off answers with. */
  urls(): { siteOrigin: string; shelfUrl: string } {
    return { siteOrigin: this.config.siteOrigin, shelfUrl: this.config.shelfUrl }
  }

  /**
   * The configured shelf origin when `origin` is exactly it, otherwise null. What comes back is
   * the configuration's own string, never the request's, so it is safe to name in a header.
   */
  allowedShelfOrigin(origin: string | undefined): string | null {
    const shelf = this.config.shelfOrigin
    return origin === shelf ? shelf : null
  }

  /** Whether `origin` is the shelf's, the only page that may exchange a seat ticket. */
  isShelfOrigin(origin: string | undefined): boolean {
    return this.allowedShelfOrigin(origin) !== null
  }

  /**
   * A one-time hand-off code for the shelf host, for someone signed in on the main site
   * (martin.cam/jackbox/go asks for it, and posts it straight to `claim` on the shelf host).
   */
  async handoff(user: AuthenticatedUser, signIn: SignIn = {}): Promise<{ code: string }> {
    await this.limit("handoff", user)
    const code = signSeatToken(this.config.seatSecret, {
      typ: "handoff",
      email: emailOf(user),
      name: shelfDisplayName(user.name, emailOf(user)),
      asid: signIn.sid ?? null,
      aiat: signIn.iat ?? null,
      exp: this.clock() + SEAT_TIMING.handoffMs,
      jti: randomUUID(),
    })
    return { code }
  }

  /**
   * The shelf host's side of the hand-off: a code from `handoff`, posted from the main site
   * (`origin`), for a shelf session cookie. A code works once, within its 30 s, while the
   * sign-in it came from still holds.
   */
  async claim(code: string, origin: string | undefined): Promise<ClaimResult> {
    if (!origin || origin !== this.config.siteOrigin) return { status: 403 }
    const now = this.clock()
    const claims = verifyShelfToken(this.config.seatSecret, code, "handoff", now)
    if (!claims) return { status: 403 }
    if (!(await this.store.spendTicket(claims.jti, 2 * SEAT_TIMING.handoffMs)))
      return { status: 403 }
    if (!this.signInHolds(claims)) return { status: 403 }
    const shelf = signSeatToken(this.config.seatSecret, {
      ...claims,
      typ: "shelf",
      exp: now + SEAT_TIMING.shelfMs,
      jti: randomUUID(),
    })
    return { status: 303, cookie: shelf }
  }

  /**
   * Who the shelf session in a Cookie header signs in: the /jackbox routes' only sign-in. 401
   * with none, two, or one that does not verify; 403 once the email is off the allowlist or
   * the main sign-in it came from was revoked; 503 when revocations cannot be read.
   */
  shelfSession(cookieHeader: string | undefined): ShelfSession {
    const values = cookieValues(cookieHeader, SHELF_COOKIE).filter(Boolean)
    if (values.length !== 1) throw new HttpError(401, "Not signed in on this host")
    const claims = verifyShelfToken(this.config.seatSecret, values[0], "shelf", this.clock())
    if (!claims) throw new HttpError(401, "Not signed in on this host")
    if (!this.signInHolds(claims)) throw new HttpError(403, "Forbidden: sign-in ended")
    return {
      user: { id: claims.email, email: claims.email, name: claims.name },
      signIn: { sid: claims.asid ?? undefined, iat: claims.aiat ?? undefined },
    }
  }

  /** The guard, as a yes or no; its 503 (revocations not loaded) is passed on. */
  private signInHolds(claims: SeatClaims | ShelfClaims): boolean {
    try {
      this.guard(claims)
      return true
    } catch (error) {
      if (error instanceof HttpError && error.status === 503) throw error
      return false
    }
  }

  /**
   * The stream host's exchange: a ticket from `join`, posted by the shelf (from `origin`) to
   * the stream host and passed on by the edge, for a seat cookie. A ticket works once, within
   * its 30 s, while its seat is still live in the session it was issued for.
   */
  async exchangeSeat(ticket: string, origin: string | undefined): Promise<SeatExchangeResult> {
    if (!this.isShelfOrigin(origin)) return { status: 403 }
    const now = this.clock()
    const claims = verifySeatToken(this.config.seatSecret, ticket, "ticket", now)
    if (!claims) return { status: 403 }
    // Burnt before anything else is looked at, so two racing exchanges cannot both pass.
    if (!(await this.store.spendTicket(claims.jti, 2 * SEAT_TIMING.ticketMs)))
      return { status: 403 }
    if (!(await this.seatHolds(claims, now))) return { status: 403 }
    const seat = signSeatToken(this.config.seatSecret, {
      ...claims,
      typ: "seat",
      exp: now + SEAT_TIMING.seatMs,
      jti: randomUUID(),
    })
    return { status: 204, cookie: seat }
  }

  /** Give the seat back. Its page may still be open, so the next heartbeat may recheck. */
  async leave(user: AuthenticatedUser): Promise<void> {
    if (await this.store.leave(emailOf(user))) await this.store.markRecheckDue(this.clock())
  }

  /**
   * Remove someone from this session: the seat goes, they cannot take one again until the
   * session ends or Martin lets them back, and their open page is cut by a recheck.
   */
  async kick(user: AuthenticatedUser, email: string): Promise<void> {
    await this.moderator(user)
    await this.store.kick(email.trim().toLowerCase())
    await this.store.markRecheckDue(this.clock())
  }

  /** Let someone kicked from this session take a seat again. */
  async unkick(user: AuthenticatedUser, email: string): Promise<void> {
    await this.moderator(user)
    await this.store.unkick(email.trim().toLowerCase())
  }

  async recheck(user: AuthenticatedUser): Promise<void> {
    await this.moderator(user)
    const lock = await this.store.getLock()
    if (!lock || lock.stopping) throw new HttpError(409, "Nothing is running.")
    await this.send("recheck", { sid: lock.sid })
  }

  /**
   * The edge's question for every stream request (plan 5.3): may the browser this Cookie header
   * came from watch, and as what? Only the seat cookie counts; the sign-in cookie is never
   * read here, and never reaches the stream host. Nothing here sets a cookie or says where to go.
   */
  async authorize(cookieHeader: string | undefined): Promise<AuthzResult> {
    const values = cookieValues(cookieHeader, SEAT_COOKIE).filter(Boolean)
    // A __Host- cookie cannot be planted from a sibling host; refuse two anyway (plan 4.3).
    if (values.length > 1) return { status: 401 }
    const now = this.clock()
    const claims = verifySeatToken(this.config.seatSecret, values[0], "seat", now)
    if (!claims) return { status: 403 }
    const lock = await this.store.getLock()
    if (!(await this.seatHolds(claims, now, lock)) || !lock) return { status: 403 }
    // The role is the lock's, now; a viewer's token never makes a controller.
    const controller = claims.role === "controller" && lock.owner === claims.email
    return { status: 204, role: controller ? "controller" : "viewer" }
  }

  /**
   * Whether the seat a ticket or seat cookie names still holds: the sign-in it came from is
   * allowlisted and not revoked, the Jackbox session it was issued in is still running, and the
   * email has a live seat and was not kicked. Throws (503) only when revocations cannot be read.
   */
  private async seatHolds(
    claims: SeatClaims,
    now: number,
    known?: JackboxLock | null
  ): Promise<boolean> {
    if (!this.signInHolds(claims)) return false
    const lock = known === undefined ? await this.store.getLock() : known
    if (!lock || lock.stopping || lock.sid !== claims.gsid) return false
    const [until, kicked] = await Promise.all([
      this.store.seatedUntil(claims.email),
      this.store.isKicked(claims.email),
    ])
    return !kicked && until !== null && until > now
  }

  /** One message from jackbox:reply. Anything that does not check out is dropped. */
  async handleReply(raw: string): Promise<boolean> {
    const now = this.clock()
    const parsed = parseReply(raw, this.config.secret, now)
    if (!parsed.ok) return false
    const reply = parsed.value
    // Anyone who can read the channel could send a captured heartbeat again within the window.
    if (!(await this.store.firstSighting(reply.sig))) return false
    await this.store.setState({
      sid: reply.sid,
      state: reply.state,
      pack: reply.pack,
      pages: reply.pages,
      err: reply.err,
      at: now,
    })

    let lock = await this.store.getLock()
    if (!lock) lock = await this.adopt(reply, now)
    if (lock && reply.sid === lock.sid) {
      await this.store.refreshLock(lock.sid, JACKBOX_TIMING.lockAfterHeartbeatMs)
      if (
        lock.stopping &&
        !lock.stopSeen &&
        (reply.state === "stopping" || reply.state === "resetting")
      ) {
        await this.store.updateLock(
          lock.sid,
          { stopSeen: true },
          JACKBOX_TIMING.lockAfterHeartbeatMs
        )
        lock = { ...lock, stopSeen: true }
      }
    }
    if (lock?.stopping && reply.state === "idle" && stopFinished(lock, now)) {
      await this.store.freeLock(lock.sid)
      lock = null
    }

    const action = watchdog({
      now,
      lock,
      reply,
      cap: await this.store.getCap(this.config.defaultCap),
      zeroSince: await this.store.getZeroSince(),
    })
    if (action.zeroSince !== undefined) await this.store.setZeroSince(action.zeroSince)
    if (action.stop) {
      if (action.stop.reason === "orphan") {
        if (now - this.lastOrphanStop >= JACKBOX_TIMING.trimCooldownMs) {
          this.lastOrphanStop = now
          await this.send("stop", { sid: action.stop.sid })
        }
      } else if (lock) {
        console.log(`[jackbox] watchdog stop (${action.stop.reason})`)
        await this.stopSession(lock)
      }
    }
    if (action.trim !== undefined && lock && (await this.store.claimTrim())) {
      await this.send("trim", { n: action.trim, sid: lock.sid })
    }
    if (lock && !lock.stopping && !action.stop && reply.sid === lock.sid) {
      await this.recheckIfDue(lock, reply.state, reply.pages, now)
    }
    return true
  }

  /**
   * After a seat is given up, dropped, or lapses, the page that held it may still be open: authz
   * runs only when a page connects. If the agent counts more pages than there are live seats,
   * send `recheck`, which has the agent close and reopen pages one at a time so each passes
   * authz again. Each viewer sees a blip of about a second, so at most one a minute, and only
   * once the agent has had time to count the page of someone who simply closed the tab.
   */
  private async recheckIfDue(
    lock: JackboxLock,
    state: AgentState,
    pages: number,
    now: number
  ): Promise<void> {
    const lapsed = await this.store.pruneSeats(now)
    if (lapsed > 0) await this.store.markRecheckDue(now)
    const since = await this.store.recheckDueSince()
    if (state !== "running" || since === null || now - since < RECHECK_SETTLE_MS) return
    if (pages <= (await this.store.seatsUsed(now))) {
      await this.store.clearRecheckDue()
      return
    }
    if (!(await this.store.claimRecheck())) return
    await this.store.clearRecheckDue()
    console.log("[jackbox] recheck: more pages than seats after a seat went")
    await this.send("recheck", { sid: lock.sid })
  }

  /** The lock back from the session record, for a heartbeat about a session the API started. */
  private async adopt(
    reply: { sid: string | null; state: AgentState; pack: string | null },
    now: number
  ): Promise<JackboxLock | null> {
    const record = await this.store.getSessionRecord()
    if (!adoptable(record, reply, now)) return null
    const lock: JackboxLock = {
      owner: record.owner,
      ownerName: record.ownerName,
      pack: record.pack,
      sid: record.sid,
      startedAt: record.startedAt,
    }
    if (!(await this.store.adoptLock(lock))) return this.store.getLock()
    console.log("[jackbox] adopted a running session whose lock had lapsed")
    return lock
  }

  private async limit(action: keyof typeof RATE_LIMITS, user: AuthenticatedUser): Promise<void> {
    const ok = await this.store.allow(action, emailOf(user), RATE_LIMITS[action], RATE_WINDOW_MS)
    if (!ok) throw new HttpError(429, "Too many tries. Wait a minute.")
  }

  private async moderator(user: AuthenticatedUser): Promise<void> {
    if (!isSuperuser(emailOf(user))) throw new HttpError(403, "Only Martin can do that.")
    await this.limit("moderate", user)
  }

  private async stopSession(lock: JackboxLock): Promise<void> {
    await this.store.updateLock(
      lock.sid,
      { stopping: true, stopAt: this.clock() },
      JACKBOX_TIMING.lockAfterHeartbeatMs
    )
    await this.store.clearSeats()
    await this.send("stop", { sid: lock.sid })
  }

  private async send(
    cmd: JackboxVerb,
    fields: { pack?: string; n?: number; sid?: string }
  ): Promise<void> {
    const message = buildCommand(this.config.secret, {
      id: randomUUID(),
      ts: this.clock(),
      cmd,
      ...fields,
    })
    await this.publish(JACKBOX_CMD_CHANNEL, JSON.stringify(message))
  }
}
