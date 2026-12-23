import { installedPackIds } from "@cnet/core/jackbox/packs"
import { DEFAULT_VIEWER_CAP } from "@cnet/core/jackbox/protocol"
import { jackboxEnabled } from "@cnet/core/jackbox/settings"

type Env = Record<string, string | undefined>

export type JackboxConfig = {
  secret: string
  /** JACKBOX_VIEWER_CAP, or 6. Redis `jackbox:cap` overrides it at run time. */
  defaultCap: number
  packs: Set<string>
  authzHost: string
  authzPort: number
}

/**
 * The Jackbox feature is on only when both its command secret and the shared session cookie are
 * configured: without AUTH_COOKIE_DOMAIN the jackbox and stream hosts cannot see the sign-in,
 * and without JACKBOX_CMD_SECRET nothing can talk to the agent. Off, every /jackbox route
 * answers 404 and no listener, subscriber or Redis key exists.
 */
export function jackboxConfig(env: Env = process.env): JackboxConfig | null {
  const secret = env.JACKBOX_CMD_SECRET?.trim()
  if (!secret || !jackboxEnabled(env)) return null
  const cap = Number.parseInt(env.JACKBOX_VIEWER_CAP ?? "", 10)
  const port = Number.parseInt(env.JACKBOX_AUTHZ_PORT ?? "", 10)
  return {
    secret,
    defaultCap: Number.isInteger(cap) && cap > 0 && cap <= 100 ? cap : DEFAULT_VIEWER_CAP,
    packs: installedPackIds(env),
    authzHost: env.JACKBOX_AUTHZ_HOST?.trim() || "127.0.0.1",
    // 0 (a free port) is for tests.
    authzPort: Number.isInteger(port) && port >= 0 && port < 65536 ? port : 4005,
  }
}
