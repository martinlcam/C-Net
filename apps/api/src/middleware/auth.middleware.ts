import { getAllowlistEntry, isSuperuser, verifyToken } from "@cnet/core"
import type { Request } from "express"

/**
 * NextAuth session-cookie names, newest (Auth.js v5) first, including the
 * `__Secure-` prefixed production variants. The cookie value is a JWT signed
 * with NEXTAUTH_SECRET, which `verifyToken` validates with the same secret.
 */
const SESSION_COOKIE_NAMES = [
  "__Secure-authjs.session-token",
  "authjs.session-token",
  "__Secure-next-auth.session-token",
  "next-auth.session-token",
]

/** Pull the JWT from the Authorization header, falling back to the session cookie. */
export function extractToken(request: Request): string | null {
  const authHeader = request.headers.authorization
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7)
  }

  const cookies = (request as Request & { cookies?: Record<string, string> }).cookies
  if (cookies) {
    for (const name of SESSION_COOKIE_NAMES) {
      const value = cookies[name]
      if (value) return value
    }
  }

  return null
}

function forbidden(message: string): Error {
  // Named ForbiddenError so the error handler maps it to 403 (not 500).
  const error = new Error(message)
  error.name = "ForbiddenError"
  return error
}

/**
 * The user behind a session token. Being on the allowlist is checked on every request, not
 * only at sign-in: a session lasts 30 days, and taking someone off the list has to end it.
 */
export function verifySession(token: string | null): ReturnType<typeof verifyToken> {
  if (!token) throw new Error("No authentication token provided")
  let user: ReturnType<typeof verifyToken>
  try {
    user = verifyToken(token)
  } catch {
    throw new Error("Invalid or expired token")
  }
  if (!user.email || !getAllowlistEntry(user.email)) throw forbidden("Forbidden: no longer invited")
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
