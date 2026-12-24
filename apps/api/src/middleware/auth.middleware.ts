import {
  getAllowlistEntry,
  isSuperuser,
  readSessionCookie,
  type VerifiedSession,
  verifySessionToken,
  type verifyToken,
} from "@cnet/core"
import type { Request } from "express"
import { assertNotRevoked } from "../lib/revocations"

/**
 * Pull the JWT from the Authorization header, falling back to the session cookie. The cookie is
 * read from the raw header, not cookie-parser's object, because cookie-parser keeps only one of
 * two cookies with the same name: with AUTH_COOKIE_DOMAIN set, a name sent twice (a cookie
 * planted from a sibling host beside the real one) is refused, and the request is unsigned.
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

export function expressAuthentication(
  request: Request,
  securityName: string,
  scopes?: string[]
): Promise<unknown> {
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
