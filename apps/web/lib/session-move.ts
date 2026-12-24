import {
  cookieValues,
  HOST_SESSION_COOKIE,
  hostSessionCookie,
  NEXTAUTH_SECURE_SESSION_COOKIE,
  SHARED_SESSION_COOKIE,
} from "@cnet/core/access/session-cookie"

/*
 * Moving a sign-in from an older cookie into __Host-cnet.session-token, so the change to a
 * host-only cookie signs nobody out (docs/sessions.md, "The cookie").
 *
 * The older cookies are __Secure-cnet.session-token on Domain=.martin.cam (the Jackbox shelf's,
 * which every *.martin.cam host was sent) and next-auth's own __Secure-authjs.session-token. The
 * value is the same 30-day JWT whatever the cookie is called, so on martin.cam the proxy copies
 * it across, with the expiry the token carries, and expires the old cookie in the same answer.
 * The request goes on with the new cookie in its Cookie header, so the page it asked for is
 * already signed in. Nothing is verified here (the proxy holds no keys): a value that does not
 * verify is refused by next-auth and the API exactly as it would have been before.
 *
 * Only on the site's own host: on any other host the new cookie would be that host's, and
 * expiring the shared one there would sign the browser out of martin.cam. A name sent twice is
 * not moved, only expired (the shelf's anti-swap rule). Once every old cookie has expired (30
 * days after this ships), this file and its call in proxy.ts can go.
 */

type Env = Record<string, string | undefined>

/** An old cookie to expire, with the Domain it was set on (none: host-only). */
export type ExpiredCookie = { name: string; domain?: string }

export type SessionMove = {
  /** The value and life (seconds) of the new cookie, when one is moved. */
  move: { value: string; maxAge: number } | null
  expire: ExpiredCookie[]
  /** The request's Cookie header with the old cookies out and the new one in. */
  cookieHeader: string
}

const OLD: { name: string; shared: boolean }[] = [
  { name: SHARED_SESSION_COOKIE, shared: true },
  { name: NEXTAUTH_SECURE_SESSION_COOKIE, shared: false },
]

function base64UrlJson(segment: string): unknown {
  const b64 = segment.replace(/-/g, "+").replace(/_/g, "/")
  const binary = atob(b64)
  const bytes = Uint8Array.from(binary, (ch) => ch.codePointAt(0) ?? 0)
  return JSON.parse(new TextDecoder().decode(bytes))
}

/** The `exp` a JWT says it has, unverified, in epoch seconds. */
function claimedExpiry(token: string): number | null {
  const payload = token.split(".")[1]
  if (!payload) return null
  try {
    const claims = base64UrlJson(payload) as { exp?: unknown }
    return typeof claims.exp === "number" && Number.isFinite(claims.exp) ? claims.exp : null
  } catch {
    return null
  }
}

function withoutNames(header: string, names: string[]): string[] {
  return header
    .split(";")
    .map((p) => p.trim())
    .filter((p) => p && !names.includes(p.slice(0, Math.max(0, p.indexOf("="))).trim()))
}

/**
 * What to do about the old sign-in cookies on this request, or null for nothing. `host` is the
 * request's Host header; `siteUrl` the site's own URL; `now` in epoch seconds.
 */
export function planSessionMove(
  cookieHeader: string | null,
  host: string | null,
  siteUrl: string,
  now: number,
  env: Env = process.env
): SessionMove | null {
  if (!cookieHeader || !host || !hostSessionCookie(env)) return null
  let siteHost: string
  try {
    siteHost = new URL(siteUrl).hostname.toLowerCase()
  } catch {
    return null
  }
  if (host.toLowerCase().replace(/:\d+$/, "") !== siteHost) return null

  const present = OLD.filter((o) => cookieValues(cookieHeader, o.name).length > 0)
  if (present.length === 0) return null
  const expire = present.map((o) =>
    o.shared ? { name: o.name, domain: siteHost } : { name: o.name }
  )

  let move: SessionMove["move"] = null
  if (cookieValues(cookieHeader, HOST_SESSION_COOKIE).filter(Boolean).length === 0) {
    for (const o of present) {
      const values = cookieValues(cookieHeader, o.name).filter(Boolean)
      if (values.length !== 1) continue
      const exp = claimedExpiry(values[0])
      if (exp === null || exp <= now) continue
      move = { value: values[0], maxAge: exp - now }
      break
    }
  }

  const kept = withoutNames(
    cookieHeader,
    OLD.map((o) => o.name)
  )
  if (move) kept.push(`${HOST_SESSION_COOKIE}=${move.value}`)
  return { move, expire, cookieHeader: kept.join("; ") }
}
