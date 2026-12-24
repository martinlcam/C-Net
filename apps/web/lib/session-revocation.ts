import {
  isRevoked,
  REVOCATION_KEEP_MS,
  type RevocableClaims,
  RevocationCache,
  type Revocations,
} from "@cnet/core/auth/revocation"
import { db, loadRevocations, recordAuthSession, revokeAuthSession } from "@cnet/db"

/*
 * Session revocation on the web side (packages/core/src/auth/revocation.ts). next-auth runs the
 * jwt callback for every server-side session read (auth(), /api/auth/session), so that is where
 * a sign-in gets its session id and where a revoked token is turned away: returning null makes
 * auth() see no session, and /api/auth/session clears the cookie.
 *
 * If the revocations have never loaded (Postgres down since this process started), the web lets
 * the token through and logs: it only renders pages, and the API, which refuses in that case,
 * guards every action and every byte of data.
 */

export type SessionJwtDeps = {
  revocations: () => Promise<Revocations | null>
  record: (sid: string, email: string) => Promise<void>
  newSid: () => string
  log: (message: string) => void
}

type Token = RevocableClaims & Record<string, unknown>

/**
 * At sign-in (`signingIn` set), stamp a new session id into the token and record it. On every
 * later read, null if the token has been revoked.
 */
export async function sessionJwt<T extends Token>(
  token: T,
  signingIn: { email?: string | null } | undefined,
  deps: SessionJwtDeps
): Promise<T | null> {
  if (signingIn) {
    const sid = deps.newSid()
    const email = signingIn.email ?? (typeof token.email === "string" ? token.email : undefined)
    if (email) {
      // A sign-in whose sid could not be recorded still works; it can be ended by email.
      await deps.record(sid, email).catch((error: unknown) => {
        deps.log(`Could not record session ${sid}: ${String(error)}`)
      })
    }
    return { ...token, sid } as T
  }
  const revocations = await deps.revocations()
  if (!revocations) {
    deps.log("Session revocations not loaded; letting the session through")
    return token
  }
  return isRevoked(token, revocations) ? null : token
}

/**
 * A normal sign-out revokes the session id it ends. The cookie is cleared anyway; recording the
 * sign-out as a revocation also ends what was handed on from this sign-in, which carries its
 * sid: the Jackbox shelf session (12 h) and seat cookie, at their next check, within the 5 s the
 * API takes to reload the list. It ends a copied cookie value too. A token without a sid (from
 * before sids) has nothing to revoke here. A failed write is logged and the sign-out goes on:
 * the cookie is still cleared, but the shelf session then lasts its 12 h.
 */
export async function revokeOnSignOut(
  token: Record<string, unknown> | null | undefined,
  revoke: (sid: string) => Promise<unknown>,
  log: (message: string) => void
): Promise<void> {
  const sid = token?.sid
  if (typeof sid !== "string" || !sid) return
  await revoke(sid).catch((error: unknown) => {
    log(`Could not revoke session ${sid} at sign-out: ${String(error)}`)
  })
}

/** revokeOnSignOut on Postgres. */
export const revokeOnSignOutInDb = (token: Record<string, unknown> | null | undefined) =>
  revokeOnSignOut(
    token,
    (sid) => revokeAuthSession(db, sid, new Date()),
    (message) => console.error(message)
  )

let cache: RevocationCache | null = null

/** The jwt callback's dependencies, on Postgres; the list is read at most every 5 s. */
export function dbSessionDeps(): SessionJwtDeps {
  return {
    revocations: () => {
      cache ??= new RevocationCache(() =>
        loadRevocations(db, new Date(Date.now() - REVOCATION_KEEP_MS))
      )
      return cache.fresh()
    },
    record: (sid, email) => recordAuthSession(db, sid, email),
    newSid: () => crypto.randomUUID(),
    log: (message) => console.error(message),
  }
}
