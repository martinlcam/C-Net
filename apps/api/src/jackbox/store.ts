import {
  AGENT_STATES,
  type AgentState,
  JACKBOX_KEY_PREFIXES,
  JACKBOX_KEYS,
  JACKBOX_TIMING,
  type JackboxReply,
} from "@cnet/core/jackbox/protocol"
import type { Redis } from "ioredis"

/*
 * The Jackbox keys in Redis (plan 5.4). Only the API writes them; the agent can neither read nor
 * write keys (its ACL user has `resetkeys`). Everything that has to be atomic is one command or
 * one Lua script, so two API calls racing cannot both win the lock or overfill the seats.
 */

export type JackboxLock = {
  owner: string
  ownerName: string
  pack: string
  sid: string
  startedAt: number
  /** When Stop was sent: the lock is freed when the agent reports idle after it. */
  stopping?: boolean
  stopAt?: number
  /** The agent has reported stopping or resetting for this session since Stop. */
  stopSeen?: boolean
}

/** What the API needs to adopt a session again after the lock lapsed. */
export type SessionRecord = Pick<JackboxLock, "owner" | "ownerName" | "pack" | "sid" | "startedAt">

export type StoredState = Pick<JackboxReply, "sid" | "state" | "pack" | "pages" | "err"> & {
  at: number
}

/**
 * Take or refresh a seat. Someone kicked from this session gets none (-1). A live member
 * refreshes; the owner always gets one; anyone else gets one only while the live seats,
 * counting the owner's as held, are under the cap (0 when full). Lapsed seats are left for the
 * heartbeat to prune, because a lapsed seat whose page may still be open is what sends a
 * recheck. KEYS[1] seats, KEYS[2] kicked; ARGV now, expiry, cap, email, owner.
 */
const JOIN_LUA = `
local now = tonumber(ARGV[1])
local email = ARGV[4]
local owner = ARGV[5]
if redis.call('SISMEMBER', KEYS[2], email) == 1 then return -1 end
local mine = tonumber(redis.call('ZSCORE', KEYS[1], email) or '0')
if mine > now or email == owner then
  redis.call('ZADD', KEYS[1], ARGV[2], email)
  return 1
end
local used = redis.call('ZCOUNT', KEYS[1], '(' .. ARGV[1], '+inf')
if owner ~= '' and tonumber(redis.call('ZSCORE', KEYS[1], owner) or '0') <= now then
  used = used + 1
end
if used < tonumber(ARGV[3]) then
  redis.call('ZADD', KEYS[1], ARGV[2], email)
  return 1
end
return 0
`

/** INCR a rate-limit counter, starting its window on the first hit. KEYS[1]; ARGV window ms. */
const HIT_LUA = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return n
`

/** Set KEYS[1] to ARGV[2] for ARGV[3] seconds only if it still holds ARGV[1]. */
const CAS_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
  return 1
end
return 0
`

const LOCK_SID = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local ok, lock = pcall(cjson.decode, raw)
if not ok or type(lock) ~= 'table' or lock.sid ~= ARGV[1] then return 0 end
`

/** Expire the lock in ARGV[2] seconds if it is the session ARGV[1]. */
const REFRESH_LUA = `${LOCK_SID}
redis.call('EXPIRE', KEYS[1], ARGV[2])
return 1
`

/** Delete the lock and the session's keys if the lock is the session ARGV[1]. */
const FREE_LUA = `${LOCK_SID}
redis.call('DEL', KEYS[1], KEYS[2], KEYS[3], KEYS[4], KEYS[5], KEYS[6], KEYS[7])
return 1
`

/** The keys that belong to one session, other than the lock. */
const SESSION_KEYS = [
  JACKBOX_KEYS.seats,
  JACKBOX_KEYS.zeroSince,
  JACKBOX_KEYS.trimmed,
  JACKBOX_KEYS.kicked,
  JACKBOX_KEYS.session,
  JACKBOX_KEYS.recheckDue,
] as const

/** Long enough to outlive any session (4 h) and an outage at its end. */
const SESSION_RECORD_MS = JACKBOX_TIMING.maxSessionMs + 60 * 60_000

const sec = (ms: number) => Math.ceil(ms / 1000)

function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export class JackboxStore {
  constructor(private readonly redis: Redis) {}

  async getLock(): Promise<JackboxLock | null> {
    return parseJson<JackboxLock>(await this.redis.get(JACKBOX_KEYS.lock))
  }

  /** Take the one session, or false when someone holds it. */
  async takeLock(lock: JackboxLock): Promise<boolean> {
    const ok = await this.redis.set(
      JACKBOX_KEYS.lock,
      JSON.stringify(lock),
      "EX",
      sec(JACKBOX_TIMING.lockStartMs),
      "NX"
    )
    return ok === "OK"
  }

  /**
   * Change the lock if it is still the session `sid`, with a fresh lifetime. Compare-and-set, so
   * a heartbeat's refresh can never write back a lock from before Stop marked it.
   */
  async updateLock(sid: string, change: Partial<JackboxLock>, ttlMs: number): Promise<boolean> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const raw = await this.redis.get(JACKBOX_KEYS.lock)
      const lock = parseJson<JackboxLock>(raw)
      if (!raw || !lock || lock.sid !== sid) return false
      const done = await this.redis.eval(
        CAS_LUA,
        1,
        JACKBOX_KEYS.lock,
        raw,
        JSON.stringify({ ...lock, ...change }),
        String(sec(ttlMs))
      )
      if (done === 1) return true
    }
    return false
  }

  /** Give the lock of session `sid` a fresh lifetime, leaving its content alone. */
  async refreshLock(sid: string, ttlMs: number): Promise<void> {
    await this.redis.eval(REFRESH_LUA, 1, JACKBOX_KEYS.lock, sid, String(sec(ttlMs)))
  }

  /** Free the lock if it is still the session `sid`, and every seat with it. */
  async freeLock(sid: string): Promise<void> {
    await this.redis.eval(
      FREE_LUA,
      1 + SESSION_KEYS.length,
      JACKBOX_KEYS.lock,
      ...SESSION_KEYS,
      sid
    )
  }

  /** Take the lock again for a session the agent still runs (adoption), if nobody holds it. */
  async adoptLock(lock: JackboxLock): Promise<boolean> {
    const ok = await this.redis.set(
      JACKBOX_KEYS.lock,
      JSON.stringify(lock),
      "EX",
      sec(JACKBOX_TIMING.lockAfterHeartbeatMs),
      "NX"
    )
    return ok === "OK"
  }

  async getSessionRecord(): Promise<SessionRecord | null> {
    return parseJson<SessionRecord>(await this.redis.get(JACKBOX_KEYS.session))
  }

  async setSessionRecord(record: SessionRecord): Promise<void> {
    const { owner, ownerName, pack, sid, startedAt } = record
    await this.redis.set(
      JACKBOX_KEYS.session,
      JSON.stringify({ owner, ownerName, pack, sid, startedAt }),
      "PX",
      SESSION_RECORD_MS
    )
  }

  async clearSessionRecord(): Promise<void> {
    await this.redis.del(JACKBOX_KEYS.session)
  }

  /**
   * True the first time a signed reply is seen. Keyed on the signature, which covers every
   * field, so only a byte-for-byte replay is refused, whatever ids the agent uses. Kept for
   * twice the time window, after which the window refuses it anyway.
   */
  async firstSighting(sig: string): Promise<boolean> {
    const ok = await this.redis.set(
      `${JACKBOX_KEY_PREFIXES.replySeen}${sig}`,
      "1",
      "PX",
      2 * JACKBOX_TIMING.commandWindowMs,
      "NX"
    )
    return ok === "OK"
  }

  /**
   * True the first time a seat ticket's id is spent, so a ticket works once. Kept for longer
   * than a ticket lives, after which its expiry refuses it anyway.
   */
  async spendTicket(jti: string, ttlMs: number): Promise<boolean> {
    const ok = await this.redis.set(
      `${JACKBOX_KEY_PREFIXES.ticketUsed}${jti}`,
      "1",
      "PX",
      ttlMs,
      "NX"
    )
    return ok === "OK"
  }

  /** Count one `action` by `email`; true while the count is within `limit` per `windowMs`. */
  async allow(action: string, email: string, limit: number, windowMs: number): Promise<boolean> {
    const n = await this.redis.eval(
      HIT_LUA,
      1,
      `${JACKBOX_KEY_PREFIXES.rate}${action}:${email}`,
      String(windowMs)
    )
    return Number(n) <= limit
  }

  async getState(): Promise<StoredState | null> {
    const s = parseJson<StoredState>(await this.redis.get(JACKBOX_KEYS.state))
    return s && AGENT_STATES.includes(s.state as AgentState) ? s : null
  }

  async setState(state: StoredState): Promise<void> {
    await this.redis.set(
      JACKBOX_KEYS.state,
      JSON.stringify(state),
      "EX",
      sec(JACKBOX_TIMING.offlineAfterMs)
    )
  }

  async getCap(defaultCap: number): Promise<number> {
    const n = Number.parseInt((await this.redis.get(JACKBOX_KEYS.cap)) ?? "", 10)
    return Number.isInteger(n) && n > 0 && n <= 100 ? n : defaultCap
  }

  /** 1 seated, 0 full, -1 kicked from this session. */
  async join(email: string, owner: string, cap: number, now: number): Promise<1 | 0 | -1> {
    const ok = await this.redis.eval(
      JOIN_LUA,
      2,
      JACKBOX_KEYS.seats,
      JACKBOX_KEYS.kicked,
      String(now),
      String(now + JACKBOX_TIMING.seatLeaseMs),
      String(cap),
      email,
      owner
    )
    return ok === 1 ? 1 : ok === -1 ? -1 : 0
  }

  /** Give a seat back; true when there was one to give. */
  async leave(email: string): Promise<boolean> {
    return (await this.redis.zrem(JACKBOX_KEYS.seats, email)) > 0
  }

  /** Remove an email from this session: its seat goes, and it cannot take one again. */
  async kick(email: string): Promise<void> {
    await this.redis
      .multi()
      .zrem(JACKBOX_KEYS.seats, email)
      .sadd(JACKBOX_KEYS.kicked, email)
      .pexpire(JACKBOX_KEYS.kicked, SESSION_RECORD_MS)
      .exec()
  }

  async unkick(email: string): Promise<void> {
    await this.redis.srem(JACKBOX_KEYS.kicked, email)
  }

  async isKicked(email: string): Promise<boolean> {
    return (await this.redis.sismember(JACKBOX_KEYS.kicked, email)) === 1
  }

  async kickedEmails(): Promise<string[]> {
    return (await this.redis.smembers(JACKBOX_KEYS.kicked)).sort()
  }

  /** Drop lapsed seats; how many there were. */
  async pruneSeats(now: number): Promise<number> {
    return this.redis.zremrangebyscore(JACKBOX_KEYS.seats, "-inf", now)
  }

  /** Note when a seat first went since the last recheck; a later one keeps the first time. */
  async markRecheckDue(now: number): Promise<void> {
    await this.redis.set(
      JACKBOX_KEYS.recheckDue,
      String(now),
      "PX",
      JACKBOX_TIMING.lockStartMs,
      "NX"
    )
  }

  /** When a seat first went since the last recheck, or null. */
  async recheckDueSince(): Promise<number | null> {
    const n = Number((await this.redis.get(JACKBOX_KEYS.recheckDue)) ?? Number.NaN)
    return Number.isFinite(n) ? n : null
  }

  async clearRecheckDue(): Promise<void> {
    await this.redis.del(JACKBOX_KEYS.recheckDue)
  }

  /** True when no automatic recheck went out in the cooldown, and starts a new cooldown. */
  async claimRecheck(): Promise<boolean> {
    const ok = await this.redis.set(
      JACKBOX_KEYS.rechecked,
      "1",
      "PX",
      JACKBOX_TIMING.recheckCooldownMs,
      "NX"
    )
    return ok === "OK"
  }

  /** The seats in use now. */
  async seatsUsed(now: number): Promise<number> {
    return this.redis.zcount(JACKBOX_KEYS.seats, `(${now}`, "+inf")
  }

  /** Who holds a seat now, for the superuser's kick list. */
  async seatHolders(now: number): Promise<string[]> {
    return this.redis.zrangebyscore(JACKBOX_KEYS.seats, `(${now}`, "+inf")
  }

  async seatedUntil(email: string): Promise<number | null> {
    const score = await this.redis.zscore(JACKBOX_KEYS.seats, email)
    return score === null ? null : Number(score)
  }

  /** Clear the seats and everything else of the session but the lock (Start, Stop). */
  async clearSeats(): Promise<void> {
    await this.redis.del(...SESSION_KEYS)
  }

  async getZeroSince(): Promise<number | null> {
    const n = Number((await this.redis.get(JACKBOX_KEYS.zeroSince)) ?? Number.NaN)
    return Number.isFinite(n) ? n : null
  }

  async setZeroSince(at: number | null): Promise<void> {
    if (at === null) await this.redis.del(JACKBOX_KEYS.zeroSince)
    else await this.redis.set(JACKBOX_KEYS.zeroSince, String(at), "EX", 6 * 60 * 60)
  }

  /** True when no trim was sent in the cooldown, and starts a new cooldown. */
  async claimTrim(): Promise<boolean> {
    const ok = await this.redis.set(
      JACKBOX_KEYS.trimmed,
      "1",
      "EX",
      sec(JACKBOX_TIMING.trimCooldownMs),
      "NX"
    )
    return ok === "OK"
  }
}
