import type { Server } from "node:http"
import { getAllowlistEntry } from "@cnet/core/access/allowlist"
import { JACKBOX_REPLY_CHANNEL } from "@cnet/core/jackbox/protocol"
import { Redis } from "ioredis"
import { getRedis } from "../lib/redis-client"
import { assertNotRevoked } from "../lib/revocations"
import { HttpError } from "../middleware/error.middleware"
import { createAuthzServer } from "./authz-server"
import { jackboxConfig } from "./config"
import { JackboxService, type SeatGuard } from "./service"
import { JackboxStore } from "./store"

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379"

let service: JackboxService | null | undefined

/**
 * A seat holds only while the sign-in it came from does: the email is still allowlisted and the
 * sign-in was not revoked (docs/sessions.md). Revocations reach this within 5 s.
 */
const seatGuard: SeatGuard = ({ email, asid, aiat }) => {
  if (!getAllowlistEntry(email)) throw new Error("no longer invited")
  assertNotRevoked({ email, sid: asid ?? undefined, iat: aiat ?? undefined })
}

/** The process's Jackbox service, or null when the feature is not configured. */
export function getJackbox(): JackboxService | null {
  if (service !== undefined) return service
  const config = jackboxConfig()
  if (!config) {
    service = null
    return service
  }
  const redis = getRedis()
  service = new JackboxService(
    config,
    new JackboxStore(redis),
    (channel, message) => redis.publish(channel, message),
    seatGuard
  )
  return service
}

/** Forget the service, so the next call reads the environment again (tests). */
export function resetJackbox(): void {
  service = undefined
}

/** The service, or a 404 that looks like any unknown route when the feature is off. */
export function requireJackbox(): JackboxService {
  const s = getJackbox()
  if (!s) throw new HttpError(404, "Not found")
  return s
}

/**
 * Subscribe to the agent's replies and open the authz listener. Does nothing when the feature
 * is not configured, so a deploy without the JACKBOX_* variables changes nothing.
 */
export function startJackbox(): { authz: Server; close: () => Promise<void> } | null {
  const config = jackboxConfig()
  const s = getJackbox()
  if (!config || !s) return null

  const sub = new Redis(REDIS_URL)
  sub.on("error", (e) => console.error("[jackbox] redis subscriber error:", e.message))
  sub
    .subscribe(JACKBOX_REPLY_CHANNEL)
    .catch((e: Error) => console.error("[jackbox] subscribe failed:", e.message))
  sub.on("message", (_channel, raw: string) => {
    s.handleReply(raw).catch((e: Error) => console.error("[jackbox] reply failed:", e.message))
  })

  const authz: Server = createAuthzServer(s)
  authz.listen(config.authzPort, config.authzHost, () => {
    console.log(`Jackbox authz on http://${config.authzHost}:${config.authzPort}/jackbox/authz`)
  })

  return {
    authz,
    close: async () => {
      await new Promise<void>((resolve) => authz.close(() => resolve()))
      await sub.quit().catch(() => {})
    },
  }
}
