/*
 * The name of the next-auth session cookie, and the rule for reading it from a raw Cookie header.
 *
 * Outside development the session cookie is __Host-cnet.session-token: Secure, Path=/ and no
 * Domain, which the browser enforces for the __Host- prefix. So it is only ever sent to the host
 * that set it (martin.cam), never to a sibling such as the Jackbox stream host, and no sibling
 * host can plant a cookie of that name beside it. In development (NODE_ENV=development, plain
 * http) next-auth keeps its default names and the API accepts any of the four it has used.
 *
 * Two names came before it in production: next-auth's own host-only __Secure-authjs.session-token,
 * and __Secure-cnet.session-token on Domain=.martin.cam, which the Jackbox shelf used and which
 * every *.martin.cam host received. Neither is read as a session any more. Until 2027-01-31 the
 * web app moves one whose token verifies, is allowlisted and is not revoked into the new cookie,
 * and from then on only expires them (apps/web/lib/session-move.ts). See docs/sessions.md.
 */

/** The session cookie outside development: host-only, by the browser's own rule. */
export const HOST_SESSION_COOKIE = "__Host-cnet.session-token"

/** The old cookie on Domain=.martin.cam. Checked, moved and expired; never read as a session. */
export const SHARED_SESSION_COOKIE = "__Secure-cnet.session-token"

/** next-auth's own production name, host-only. Only checked, moved and expired. */
export const NEXTAUTH_SECURE_SESSION_COOKIE = "__Secure-authjs.session-token"

/** Every name next-auth has used for the session cookie, newest first; read in development. */
export const LEGACY_SESSION_COOKIES = [
  NEXTAUTH_SECURE_SESSION_COOKIE,
  "authjs.session-token",
  "__Secure-next-auth.session-token",
  "next-auth.session-token",
]

type Env = Record<string, string | undefined>

/**
 * Whether the session cookie is the __Host- one. Everywhere but an explicit development
 * process, as the API's other loose dev rules are: a server whose NODE_ENV is missing or
 * misspelt gets the strict cookie.
 */
export function hostSessionCookie(env: Env = process.env): boolean {
  return env.NODE_ENV !== "development"
}

/** The cookie names the API reads a session from, in order. */
export function sessionCookieNames(env: Env = process.env): string[] {
  return hostSessionCookie(env) ? [HOST_SESSION_COOKIE] : LEGACY_SESSION_COOKIES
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
 * The session cookie in a raw Cookie header. Outside development a name sent more than once is
 * refused outright rather than resolved. A __Host- cookie cannot be planted from a sibling host,
 * so this should never happen; it is kept so that, if it ever does, nobody is quietly signed in
 * as whichever copy the browser happened to put first.
 */
export function readSessionCookie(
  header: string | undefined | null,
  env: Env = process.env
): SessionCookie {
  const strict = hostSessionCookie(env)
  for (const name of sessionCookieNames(env)) {
    const values = cookieValues(header, name).filter(Boolean)
    if (values.length === 0) continue
    if (strict && values.length > 1) return { kind: "duplicate", name }
    return { kind: "one", value: values[0] }
  }
  return { kind: "none" }
}
