import jwt from "jsonwebtoken"
import type { AuthenticatedUser, JWTPayload } from "./types"

/** A verified session token: the user, and the claims session revocation reads. */
export type VerifiedSession = {
  user: AuthenticatedUser
  claims: { email?: string; sid?: string; iat?: number }
}

export function verifySessionToken(token: string): VerifiedSession {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET
  if (!secret) {
    throw new Error("AUTH_SECRET or NEXTAUTH_SECRET is not set")
  }

  const payload = jwt.verify(token, secret) as JWTPayload & { sid?: unknown }

  return {
    user: {
      id: payload.id || payload.sub,
      email: payload.email,
      name: payload.name,
    },
    claims: {
      email: payload.email,
      sid: typeof payload.sid === "string" ? payload.sid : undefined,
      iat: typeof payload.iat === "number" ? payload.iat : undefined,
    },
  }
}

export function verifyToken(token: string): AuthenticatedUser {
  return verifySessionToken(token).user
}
