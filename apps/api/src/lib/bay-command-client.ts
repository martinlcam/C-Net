import { randomUUID } from "node:crypto"
import {
  BAY_CMD_CHANNEL,
  BAY_CMD_REPLY_CHANNEL,
  BAY_INVENTORY_KEY,
  BAY_INVENTORY_MAX_AGE_MS,
  type BayCommand,
  type BayCommandReply,
  type BayInventory,
  type BayVerb,
  signCommand,
} from "@cnet/engine"
import { Redis } from "ioredis"

/*
 * Client for the cnet-bayd command channel. Publishes HMAC-signed commands to
 * Redis and awaits the agent's reply (correlated by id). One shared publisher +
 * one shared reply-subscriber for the process. See packages/engine bay-commands.
 */

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379"
const secret = () => process.env.CNET_BAYD_CMD_SECRET || ""

let pub: Redis | null = null
let sub: Redis | null = null
const pending = new Map<string, (r: BayCommandReply) => void>()

function ensure(): void {
  if (pub) return
  pub = new Redis(REDIS_URL)
  sub = new Redis(REDIS_URL)
  pub.on("error", (e) => console.error("[bay-cmd] redis error:", e.message))
  sub.on("error", (e) => console.error("[bay-cmd] redis subscriber error:", e.message))
  sub
    .subscribe(BAY_CMD_REPLY_CHANNEL)
    .catch((e: Error) => console.error("[bay-cmd] subscribe failed:", e.message))
  sub.on("message", (_ch, raw) => {
    try {
      const r = JSON.parse(raw) as BayCommandReply
      const cb = pending.get(r.id)
      if (cb) {
        pending.delete(r.id)
        cb(r)
      }
    } catch {
      /* ignore malformed reply */
    }
  })
}

/** Latest port→drive inventory published by cnet-bayd, or null if missing/stale. */
export async function getBayInventory(): Promise<BayInventory | null> {
  ensure()
  // biome-ignore lint/style/noNonNullAssertion: ensure() set pub
  const raw = await pub!.get(BAY_INVENTORY_KEY)
  if (!raw) return null
  try {
    const inv = JSON.parse(raw) as BayInventory
    if (Date.now() - inv.ts > BAY_INVENTORY_MAX_AGE_MS) return null // agent likely down
    return inv
  } catch {
    return null
  }
}

export class BayCommandError extends Error {}

/**
 * What to say when no reply came. An agent that is still publishing its inventory is
 * alive and busy, which is a different problem from one that has stopped.
 */
export function noReplyMessage(agentReporting: boolean): string {
  return agentReporting
    ? "The storage agent is busy and has not confirmed the command yet. It may still be applying; this page will show it when it does."
    : "The storage agent (cnet-bayd on the host) is not reporting, so the command did not go through."
}

export async function sendBayCommand(
  verb: BayVerb,
  args: Record<string, unknown>,
  timeoutMs = 25_000
): Promise<BayCommandReply> {
  const s = secret()
  if (!s) throw new BayCommandError("CNET_BAYD_CMD_SECRET not set — cannot issue commands")
  ensure()
  const base = { id: randomUUID(), ts: Date.now(), verb, args }
  const cmd: BayCommand = { ...base, sig: signCommand(s, base) }

  return new Promise<BayCommandReply>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(cmd.id)
      getBayInventory()
        .then((inv) => reject(new BayCommandError(noReplyMessage(inv !== null))))
        .catch(() => reject(new BayCommandError(noReplyMessage(false))))
    }, timeoutMs)
    pending.set(cmd.id, (r) => {
      clearTimeout(timer)
      resolve(r)
    })
    // biome-ignore lint/style/noNonNullAssertion: ensure() set pub
    pub!.publish(BAY_CMD_CHANNEL, JSON.stringify(cmd)).catch((e) => {
      clearTimeout(timer)
      pending.delete(cmd.id)
      reject(e)
    })
  })
}
