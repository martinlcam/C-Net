import { cookieValues } from "@cnet/core/access/session-cookie"
import { isRevoked, type Revocations } from "@cnet/core/auth/revocation"
import jwt from "jsonwebtoken"
import { OLD_SESSION_COOKIES } from "./session-move"

/*
 * The check a token must pass before lib/session-move.ts's route copies it into the __Host-
 * cookie: it verifies with AUTH_SECRET as next-auth's decode does (lib/auth.config.ts,
 * jsonwebtoken, HS256), has not expired, is for an allowlisted email, and is not revoked. When
 * the revocations cannot be read, nothing is moved: the old cookies are expired anyway, so that
 * browser signs in again.
 */

export type MoveDeps = {
  secret: string | undefined
  isAllowed: (email: string) => boolean
  revocations: () => Promise<Revocations | null>
}

export type Moved = { value: string; maxAge: number }

/** The old token to move into the __Host- cookie, with the life it has left, or null. */
export async function movableToken(
  cookieHeader: string | null,
  nowMs: number,
  deps: MoveDeps
): Promise<Moved | null> {
  if (!cookieHeader || !deps.secret) return null
  const now = Math.floor(nowMs / 1000)
  for (const old of OLD_SESSION_COOKIES) {
    const values = cookieValues(cookieHeader, old.name).filter(Boolean)
    if (values.length !== 1) continue
    let claims: jwt.JwtPayload
    try {
      const verified = jwt.verify(values[0], deps.secret, {
        algorithms: ["HS256"],
        clockTimestamp: now,
      })
      if (typeof verified === "string") continue
      claims = verified
    } catch {
      continue
    }
    if (typeof claims.exp !== "number" || claims.exp <= now) continue
    if (typeof claims.email !== "string" || !deps.isAllowed(claims.email)) continue
    const revocations = await deps.revocations()
    if (!revocations) return null
    if (isRevoked(claims, revocations)) continue
    return { value: values[0], maxAge: claims.exp - now }
  }
  return null
}
