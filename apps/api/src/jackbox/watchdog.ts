import { type AgentState, JACKBOX_TIMING } from "@cnet/core/jackbox/protocol"
import type { JackboxLock } from "./store"

/*
 * What the API does about a valid agent heartbeat (plan 5.4), as a pure function so every rule
 * can be tested without Redis or a clock: the four-hour limit, the 20-minute idle stop, the trim
 * when more pages are open than the cap, and a stop for a session the agent runs with no lock
 * (the service first adopts one it started whose lock lapsed, so only a true orphan gets here).
 */

export type WatchdogInput = {
  now: number
  lock: JackboxLock | null
  reply: { sid: string | null; state: AgentState; pages: number }
  cap: number
  zeroSince: number | null
}

export type WatchdogAction = {
  stop?: { sid: string | undefined; reason: "max-time" | "idle" | "orphan" }
  trim?: number
  /** The new idle-since mark; undefined leaves it alone. */
  zeroSince?: number | null
}

export function watchdog({ now, lock, reply, cap, zeroSince }: WatchdogInput): WatchdogAction {
  const live = reply.state === "running" || reply.state === "starting"
  if (!lock) {
    return live && reply.sid ? { stop: { sid: reply.sid, reason: "orphan" }, zeroSince: null } : {}
  }
  if (lock.stopping || reply.sid !== lock.sid) return {}
  if (now - lock.startedAt >= JACKBOX_TIMING.maxSessionMs) {
    return { stop: { sid: lock.sid, reason: "max-time" } }
  }
  if (reply.state !== "running") return {}
  if (reply.pages === 0) {
    const since = zeroSince ?? now
    if (now - since >= JACKBOX_TIMING.idleStopMs) return { stop: { sid: lock.sid, reason: "idle" } }
    return { zeroSince: since }
  }
  return reply.pages > cap ? { trim: cap, zeroSince: null } : { zeroSince: null }
}
