import { createHmac, timingSafeEqual } from "node:crypto"
import { PACK_ID_RE } from "./packs"

/*
 * The command channel between C-Net's API and the Jackbox launch agent on the Nitro (plan 5.4, 9).
 *
 *   API --PUBLISH jackbox:cmd-->   Redis --> agent   (start | stop | restart | trim | recheck)
 *   agent --PUBLISH jackbox:reply--> Redis --> API   (signed status, every 10 s and on change)
 *
 * Both directions are signed with JACKBOX_CMD_SECRET (HMAC-SHA256 over the message's other
 * fields as canonical JSON: keys sorted, no whitespace, absent fields left out). The agent's
 * Redis user may only SUBSCRIBE to jackbox:cmd and PUBLISH to jackbox:reply, so it can neither
 * forge commands nor read C-Net's keys; the HMAC means nobody else with Redis access can either.
 * Each side treats what it receives as untrusted: schema, sizes, the signature, a 60 s window
 * on `ts`, and (the agent) a seen-id cache.
 */

export const JACKBOX_CMD_CHANNEL = "jackbox:cmd"
export const JACKBOX_REPLY_CHANNEL = "jackbox:reply"

export const JACKBOX_KEYS = {
  /** {owner, ownerName, pack, sid, startedAt}: the one session. Only the API writes it. */
  lock: "jackbox:lock",
  /** The agent's last valid status, as JSON; expires when the heartbeat stops. */
  state: "jackbox:state",
  /** Sorted set, email -> seat expiry (ms). */
  seats: "jackbox:seats",
  /** Optional override of the viewer cap, set by Martin with redis-cli. */
  cap: "jackbox:cap",
  /** When the agent first reported 0 pages in a row (ms), for the idle auto-stop. */
  zeroSince: "jackbox:zero-since",
  /** Set for a short while after a trim, so one crowd is trimmed once. */
  trimmed: "jackbox:trimmed",
  /** Set of emails the superuser removed from this session; they cannot take a seat again. */
  kicked: "jackbox:kicked",
  /**
   * {owner, ownerName, pack, sid, startedAt}, kept for longer than any session may run, so a
   * session the agent still runs after the lock lapsed (an API outage) is adopted, not stopped.
   */
  session: "jackbox:session",
  /** A seat was given up or dropped since the last recheck. */
  recheckDue: "jackbox:recheck-due",
  /** Set for a while after an automatic recheck, which blips every viewer once. */
  rechecked: "jackbox:rechecked",
} as const

/**
 * Key prefixes the API writes besides JACKBOX_KEYS: replies seen, per-user rate limits, and seat
 * tickets already exchanged (jackbox/seat.ts).
 */
export const JACKBOX_KEY_PREFIXES = {
  replySeen: "jackbox:reply-seen:",
  rate: "jackbox:rate:",
  ticketUsed: "jackbox:ticket-used:",
} as const

export const JACKBOX_TIMING = {
  seatLeaseMs: 60_000,
  joinRefreshMs: 20_000,
  statusPollMs: 3_000,
  heartbeatMs: 10_000,
  /** No valid heartbeat for this long: the machine is offline. */
  offlineAfterMs: 45_000,
  /** The lock outlives the last heartbeat by this much, then frees itself. */
  lockAfterHeartbeatMs: 90_000,
  /** The lock's life from Start until the first heartbeat about it. */
  lockStartMs: 120_000,
  idleStopMs: 20 * 60_000,
  maxSessionMs: 4 * 60 * 60_000,
  commandWindowMs: 60_000,
  seenIdsKeepMs: 10 * 60_000,
  trimCooldownMs: 30_000,
  /** At most one automatic recheck in this long. */
  recheckCooldownMs: 60_000,
} as const

export const DEFAULT_VIEWER_CAP = 6

export type JackboxVerb = "start" | "stop" | "restart" | "trim" | "recheck"
export const AGENT_STATES = [
  "idle",
  "starting",
  "running",
  "stopping",
  "resetting",
  "error",
] as const
export type AgentState = (typeof AGENT_STATES)[number]

export type JackboxCommand = {
  v: 1
  id: string
  ts: number
  cmd: JackboxVerb
  pack?: string
  n?: number
  sid?: string
  sig: string
}

export type JackboxReply = {
  v: 1
  id: string
  ts: number
  type: "status"
  sid: string | null
  state: AgentState
  pack: string | null
  pages: number
  err: string | null
  sig: string
}

type Json = null | boolean | number | string | Json[] | { [k: string]: Json }

/** JSON with every object's keys sorted and no whitespace: what both sides sign. */
export function canonicalJson(value: unknown): string {
  const sort = (v: unknown): Json => {
    if (Array.isArray(v)) return v.map(sort)
    if (v && typeof v === "object") {
      const out: { [k: string]: Json } = {}
      for (const k of Object.keys(v).sort()) {
        const child = (v as Record<string, unknown>)[k]
        if (child !== undefined) out[k] = sort(child)
      }
      return out
    }
    return v as Json
  }
  return JSON.stringify(sort(value))
}

export function signMessage(secret: string, fields: Record<string, unknown>): string {
  const { sig: _sig, ...rest } = fields
  return createHmac("sha256", secret).update(canonicalJson(rest)).digest("hex")
}

function sigMatches(secret: string, msg: Record<string, unknown>): boolean {
  if (typeof msg.sig !== "string" || !/^[0-9a-f]{64}$/.test(msg.sig)) return false
  const a = Buffer.from(msg.sig, "hex")
  const b = Buffer.from(signMessage(secret, msg), "hex")
  return a.length === b.length && timingSafeEqual(a, b)
}

export function buildCommand(
  secret: string,
  fields: { id: string; ts: number; cmd: JackboxVerb; pack?: string; n?: number; sid?: string }
): JackboxCommand {
  const base = { v: 1 as const, ...fields }
  return { ...base, sig: signMessage(secret, base) }
}

export function buildReply(
  secret: string,
  fields: Omit<JackboxReply, "v" | "type" | "sig">
): JackboxReply {
  const base = { v: 1 as const, type: "status" as const, ...fields }
  return { ...base, sig: signMessage(secret, base) }
}

export type Checked<T> = { ok: true; value: T } | { ok: false; reason: string }

const MAX_MESSAGE_BYTES = 2048
const ID_RE = /^[A-Za-z0-9-]{1,64}$/
const isInt = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi

function parseObject(raw: string): Record<string, unknown> | null {
  if (typeof raw !== "string" || raw.length > MAX_MESSAGE_BYTES) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function inWindow(ts: unknown, now: number): boolean {
  return typeof ts === "number" && Math.abs(now - ts) <= JACKBOX_TIMING.commandWindowMs
}

/** An agent reply, checked field by field, then signature and window. Anything else is dropped. */
export function parseReply(raw: string, secret: string, now = Date.now()): Checked<JackboxReply> {
  const m = parseObject(raw)
  if (!m) return { ok: false, reason: "not a JSON object of sane size" }
  const allowed = new Set(["v", "id", "ts", "type", "sid", "state", "pack", "pages", "err", "sig"])
  if (Object.keys(m).some((k) => !allowed.has(k))) return { ok: false, reason: "unknown field" }
  if (m.v !== 1 || m.type !== "status") return { ok: false, reason: "wrong version or type" }
  if (typeof m.id !== "string" || !ID_RE.test(m.id)) return { ok: false, reason: "bad id" }
  if (!isInt(m.ts, 0, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "bad ts" }
  if (m.sid !== null && (typeof m.sid !== "string" || !ID_RE.test(m.sid)))
    return { ok: false, reason: "bad sid" }
  if (!AGENT_STATES.includes(m.state as AgentState)) return { ok: false, reason: "bad state" }
  if (m.pack !== null && (typeof m.pack !== "string" || !PACK_ID_RE.test(m.pack)))
    return { ok: false, reason: "bad pack" }
  if (!isInt(m.pages, 0, 1000)) return { ok: false, reason: "bad pages" }
  if (m.err !== null && (typeof m.err !== "string" || m.err.length > 200))
    return { ok: false, reason: "bad err" }
  if (!sigMatches(secret, m)) return { ok: false, reason: "bad signature" }
  if (!inWindow(m.ts, now)) return { ok: false, reason: "outside the time window" }
  return { ok: true, value: m as unknown as JackboxReply }
}

const VERBS = new Set<JackboxVerb>(["start", "stop", "restart", "trim", "recheck"])

/**
 * A command as the agent must check it (signature, window, shape); the seen-id cache is the
 * agent's own. The fake agent uses this, and the real one should do the same.
 */
export function parseCommand(
  raw: string,
  secret: string,
  now = Date.now()
): Checked<JackboxCommand> {
  const m = parseObject(raw)
  if (!m) return { ok: false, reason: "not a JSON object of sane size" }
  const allowed = new Set(["v", "id", "ts", "cmd", "pack", "n", "sid", "sig"])
  if (Object.keys(m).some((k) => !allowed.has(k))) return { ok: false, reason: "unknown field" }
  if (m.v !== 1) return { ok: false, reason: "wrong version" }
  if (typeof m.id !== "string" || !ID_RE.test(m.id)) return { ok: false, reason: "bad id" }
  if (!isInt(m.ts, 0, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: "bad ts" }
  if (!VERBS.has(m.cmd as JackboxVerb)) return { ok: false, reason: "bad cmd" }
  if (m.pack !== undefined && (typeof m.pack !== "string" || !PACK_ID_RE.test(m.pack)))
    return { ok: false, reason: "bad pack" }
  if (m.n !== undefined && !isInt(m.n, 1, 100)) return { ok: false, reason: "bad n" }
  if (m.sid !== undefined && (typeof m.sid !== "string" || !ID_RE.test(m.sid)))
    return { ok: false, reason: "bad sid" }
  if (!sigMatches(secret, m)) return { ok: false, reason: "bad signature" }
  if (!inWindow(m.ts, now)) return { ok: false, reason: "outside the time window" }
  return { ok: true, value: m as unknown as JackboxCommand }
}

/** The agent's replay guard: ids seen in the last ten minutes. The real agent keeps it on disk. */
export class SeenIds {
  private readonly seen = new Map<string, number>()
  constructor(private readonly keepMs: number = JACKBOX_TIMING.seenIdsKeepMs) {}

  /** True the first time an id is offered; false for a replay. */
  accept(id: string, now = Date.now()): boolean {
    for (const [k, at] of this.seen) if (now - at > this.keepMs) this.seen.delete(k)
    if (this.seen.has(id)) return false
    this.seen.set(id, now)
    return true
  }
}
