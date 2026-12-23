/*
 * The name of the next-auth session cookie, and the rule for reading it from a raw Cookie header.
 *
 * With AUTH_COOKIE_DOMAIN unset, nothing changes: next-auth uses its default names and the API
 * accepts any of the four it has ever used. With it set (".martin.cam" in production), the cookie
 * is renamed to __Secure-cnet.session-token and scoped to that domain, so jackbox.martin.cam
 * and the stream host see the same sign-in. The rename leaves the old host-only cookie unread:
 * signing out then expires the one cookie that is read, and no browser sends the name twice
 * because of a leftover. See docs/jackbox.md.
 */

export const SHARED_SESSION_COOKIE = "__Secure-cnet.session-token"

/** Every name next-auth has used for the session cookie, newest first. */
export const LEGACY_SESSION_COOKIES = [
  "__Secure-authjs.session-token",
  "authjs.session-token",
  "__Secure-next-auth.session-token",
  "next-auth.session-token",
]

type Env = Record<string, string | undefined>

/** The Domain the session cookie is set on, or undefined for a host-only cookie. */
export function sessionCookieDomain(env: Env = process.env): string | undefined {
  const domain = env.AUTH_COOKIE_DOMAIN?.trim()
  return domain ? domain : undefined
}

/** The cookie names the API reads a session from, in order. */
export function sessionCookieNames(env: Env = process.env): string[] {
  return sessionCookieDomain(env) ? [SHARED_SESSION_COOKIE] : LEGACY_SESSION_COOKIES
}

/** Every value a raw Cookie header gives the name, in the order the browser sent them. */
export function cookieValues(header: string | undefined | null, name: string): string[] {
  if (!header) return []
  const values: string[] = []
  for (const part of header.split(";")) {
    const eq = part.indexOf("=")
    if (eq < 0) continue
    if (part.slice(0, eq).trim() !== name) continue
    let value = part.slice(eq + 1).trim()
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2)
      value = value.slice(1, -1)
    try {
      values.push(decodeURIComponent(value))
    } catch {
      values.push(value)
    }
  }
  return values
}

export type SessionCookie =
  | { kind: "none" }
  | { kind: "one"; value: string }
  /** The name came more than once: a cookie planted beside the real one (plan 4.3). */
  | { kind: "duplicate"; name: string }

/**
 * The session cookie in a raw Cookie header. A name sent more than once is refused outright
 * rather than resolved, because the browser puts a planted cookie with a longer Path first.
 * Only the shared (Domain) cookie can be planted from a sibling host, so the check runs only
 * when AUTH_COOKIE_DOMAIN is set; without it, behaviour is what it was.
 */
export function readSessionCookie(
  header: string | undefined | null,
  env: Env = process.env
): SessionCookie {
  const strict = sessionCookieDomain(env) !== undefined
  for (const name of sessionCookieNames(env)) {
    const values = cookieValues(header, name).filter(Boolean)
    if (values.length === 0) continue
    if (strict && values.length > 1) return { kind: "duplicate", name }
    return { kind: "one", value: values[0] }
  }
  return { kind: "none" }
}
