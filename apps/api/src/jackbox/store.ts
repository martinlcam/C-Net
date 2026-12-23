import {
  AGENT_STATES,
  type AgentState,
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

export type StoredState = Pick<JackboxReply, "sid" | "state" | "pack" | "pages" | "err"> & {
  at: number
}

/**
 * Take or refresh a seat. Prune lapsed seats; a member refreshes; the owner always gets one;
 * anyone else gets one only while the seats in use, counting the owner's as held, are under the
 * cap. KEYS[1] seats; ARGV now, expiry, cap, email, owner.
 */
const JOIN_LUA = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
local email = ARGV[4]
local owner = ARGV[5]
if redis.call('ZSCORE', KEYS[1], email) or email == owner then
  redis.call('ZADD', KEYS[1], ARGV[2], email)
  return 1
end
local used = redis.call('ZCARD', KEYS[1])
if owner ~= '' and not redis.call('ZSCORE', KEYS[1], owner) then used = used + 1 end
if used < tonumber(ARGV[3]) then
  redis.call('ZADD', KEYS[1], ARGV[2], email)
  return 1
end
return 0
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
redis.call('DEL', KEYS[1], KEYS[2], KEYS[3], KEYS[4])
return 1
`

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
      4,
      JACKBOX_KEYS.lock,
      JACKBOX_KEYS.seats,
      JACKBOX_KEYS.zeroSince,
      JACKBOX_KEYS.trimmed,
      sid
    )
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

  async join(email: string, owner: string, cap: number, now: number): Promise<boolean> {
    const ok = await this.redis.eval(
      JOIN_LUA,
      1,
      JACKBOX_KEYS.seats,
      String(now),
      String(now + JACKBOX_TIMING.seatLeaseMs),
      String(cap),
      email,
      owner
    )
    return ok === 1
  }

  async leave(email: string): Promise<void> {
    await this.redis.zrem(JACKBOX_KEYS.seats, email)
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

  async clearSeats(): Promise<void> {
    await this.redis.del(JACKBOX_KEYS.seats, JACKBOX_KEYS.zeroSince, JACKBOX_KEYS.trimmed)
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
