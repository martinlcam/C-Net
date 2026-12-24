import {
  getAllowlistEntry,
  isSuperuser,
  readSessionCookie,
  type VerifiedSession,
  verifySessionToken,
  type verifyToken,
} from "@cnet/core"
import type { Request } from "express"
import { requireJackbox } from "../jackbox/runtime"
import type { SignIn } from "../jackbox/service"
import { assertNotRevoked } from "../lib/revocations"

/**
 * Pull the JWT from the Authorization header, falling back to the session cookie. The cookie is
 * read from the raw header, not cookie-parser's object, because cookie-parser keeps only one of
 * two cookies with the same name: outside development a name sent twice is refused, and the
 * request is unsigned.
 * Which names are read is in @cnet/core's session-cookie.
 */
export function extractToken(request: Request): string | null {
  const authHeader = request.headers.authorization
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7)
  }

  const cookie = readSessionCookie(request.headers.cookie)
  return cookie.kind === "one" ? cookie.value : null
}

/**
 * The sign-in's session id and issue time, for a request that has already passed
 * expressAuthentication. Empty if the token cannot be read again, which a passed request's can.
 */
export function signInClaims(request: Request): { sid?: string; iat?: number } {
  const token = extractToken(request)
  if (!token) return {}
  try {
    const { sid, iat } = verifySessionToken(token).claims
    return { sid, iat }
  } catch {
    return {}
  }
}

function forbidden(message: string): Error {
  // Named ForbiddenError so the error handler maps it to 403 (not 500).
  const error = new Error(message)
  error.name = "ForbiddenError"
  return error
}

/**
 * The user behind a session token. Being on the allowlist is checked on every request, not
 * only at sign-in: a session lasts 30 days, and taking someone off the list has to end it. So
 * is revocation: a superuser can end one session, or every session of an email
 * (lib/revocations.ts, controllers/sessions.controller.ts).
 */
export function verifySession(token: string | null): ReturnType<typeof verifyToken> {
  if (!token) throw new Error("No authentication token provided")
  let verified: VerifiedSession
  try {
    verified = verifySessionToken(token)
  } catch {
    throw new Error("Invalid or expired token")
  }
  const { user, claims } = verified
  if (!user.email || !getAllowlistEntry(user.email)) throw forbidden("Forbidden: no longer invited")
  assertNotRevoked(claims)
  return user
}

/** The main sign-in a shelf session came from, set by the "jackbox" scheme. */
export type JackboxRequest = Request & { jackboxSignIn?: SignIn }

/**
 * The "jackbox" scheme: the /jackbox routes on the shelf host are signed in by the shelf
 * session cookie alone, which the hand-off set (docs/jackbox.md). The main sign-in cookie is
 * host-only on martin.cam and never reaches the shelf host; a bearer token is not read either.
 * Allowlist and revocation are checked on every call, as for the main sign-in.
 */
function jackboxAuthentication(request: Request): Promise<unknown> {
  try {
    const { user, signIn } = requireJackbox().shelfSession(request.headers.cookie)
    ;(request as JackboxRequest).jackboxSignIn = signIn
    return Promise.resolve(user)
  } catch (error) {
    return Promise.reject(error)
  }
}

export function expressAuthentication(
  request: Request,
  securityName: string,
  scopes?: string[]
): Promise<unknown> {
  if (securityName === "jackbox") return jackboxAuthentication(request)
  if (securityName !== "jwt") {
    return Promise.reject(new Error(`Unknown security scheme: ${securityName}`))
  }

  try {
    const user = verifySession(extractToken(request))
    // `superuser` scope gates host-global admin features (e.g. the ZFS bay GUI) to
    // the allowlisted owner. Reuses the same email allowlist as the Vault.
    if (scopes?.includes("superuser") && !isSuperuser(user.email)) {
      throw forbidden("Forbidden: superuser access required")
    }
    return Promise.resolve(user)
  } catch (error) {
    return Promise.reject(error)
  }
}
