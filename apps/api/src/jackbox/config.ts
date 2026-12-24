import { installedPackIds } from "@cnet/core/jackbox/packs"
import { DEFAULT_VIEWER_CAP } from "@cnet/core/jackbox/protocol"
import { jackboxEnabled, jackboxUrl } from "@cnet/core/jackbox/settings"

type Env = Record<string, string | undefined>

export type JackboxConfig = {
  secret: string
  /** JACKBOX_SEAT_SECRET: signs hand-off codes, shelf sessions, tickets and seat cookies. */
  seatSecret: string
  /** The shelf's origin (JACKBOX_URL's): the only page a seat ticket is exchanged from. */
  shelfOrigin: string
  /** The main site's origin (NEXT_PUBLIC_SITE_URL's): the only page a hand-off is posted from. */
  siteOrigin: string
  /** Where a claimed hand-off sends the browser: the shelf. */
  shelfUrl: string
  /** JACKBOX_VIEWER_CAP, or 6. Redis `jackbox:cap` overrides it at run time. */
  defaultCap: number
  packs: Set<string>
  authzHost: string
  authzPort: number
}

const DEFAULT_SITE_URL = "https://martin.cam"

/** The main site's origin, as the web app reads its own (apps/web lib/site.ts). */
function siteOrigin(env: Env): string {
  try {
    return new URL(env.NEXT_PUBLIC_SITE_URL?.trim() || DEFAULT_SITE_URL).origin
  } catch {
    return DEFAULT_SITE_URL
  }
}

/**
 * The Jackbox feature is on only when both its command secret and its seat secret are set:
 * without JACKBOX_CMD_SECRET nothing can talk to the agent, and without JACKBOX_SEAT_SECRET the
 * shelf and stream hosts have no credential to check. Off, every /jackbox route answers 404 and no listener,
 * subscriber or Redis key exists. The seat secret must be a key of its own: one equal to the
 * command secret (which the Nitro holds) or the sign-in secret is refused, and the feature stays
 * off.
 */
export function jackboxConfig(env: Env = process.env): JackboxConfig | null {
  const secret = env.JACKBOX_CMD_SECRET?.trim()
  const seatSecret = env.JACKBOX_SEAT_SECRET?.trim()
  if (!secret || !seatSecret || !jackboxEnabled(env)) return null
  const authSecret = (env.AUTH_SECRET ?? env.NEXTAUTH_SECRET)?.trim()
  if (seatSecret === secret || seatSecret === authSecret) {
    console.error(
      "[jackbox] JACKBOX_SEAT_SECRET must differ from JACKBOX_CMD_SECRET and AUTH_SECRET; off."
    )
    return null
  }
  const cap = Number.parseInt(env.JACKBOX_VIEWER_CAP ?? "", 10)
  const port = Number.parseInt(env.JACKBOX_AUTHZ_PORT ?? "", 10)
  return {
    secret,
    seatSecret,
    shelfOrigin: new URL(jackboxUrl(env)).origin,
    siteOrigin: siteOrigin(env),
    shelfUrl: jackboxUrl(env),
    defaultCap: Number.isInteger(cap) && cap > 0 && cap <= 100 ? cap : DEFAULT_VIEWER_CAP,
    packs: installedPackIds(env),
    authzHost: env.JACKBOX_AUTHZ_HOST?.trim() || "127.0.0.1",
    // 0 (a free port) is for tests.
    authzPort: Number.isInteger(port) && port >= 0 && port < 65536 ? port : 4005,
  }
}
