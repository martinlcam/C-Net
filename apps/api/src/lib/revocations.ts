import {
  isRevoked,
  REVOCATION_KEEP_MS,
  type RevocableClaims,
  RevocationCache,
  type Revocations,
} from "@cnet/core/auth/revocation"
import { db, loadRevocations } from "@cnet/db"
import { HttpError } from "../middleware/error.middleware"

/*
 * The API's copy of the revoked sessions (packages/core/src/auth/revocation.ts), refreshed from
 * Postgres every 5 s so verifySession can stay synchronous. index.ts starts it before the API
 * listens. Until it has loaded once, every session is refused with a 503: the API cannot tell
 * a revoked session from a good one. A process that never started it (a test that builds the
 * app without it) checks nothing.
 */

let cache: RevocationCache | null = null

export const loadFromDb = (): Promise<Revocations> =>
  loadRevocations(db, new Date(Date.now() - REVOCATION_KEEP_MS))

/** Start keeping the list; resolves once the first load has been tried. */
export function startRevocations(load: () => Promise<Revocations> = loadFromDb): Promise<void> {
  cache?.stop()
  cache = new RevocationCache(load)
  return cache.start()
}

export function stopRevocations(): void {
  cache?.stop()
  cache = null
}

/** Load again now, so a revocation made by this process applies to its next request. */
export async function refreshRevocations(): Promise<void> {
  await cache?.refresh()
}

/** Throw if a verified token has been revoked. */
export function assertNotRevoked(claims: RevocableClaims): void {
  if (!cache) return
  const revocations = cache.current()
  if (!revocations) throw new HttpError(503, "Session check unavailable, try again shortly")
  if (isRevoked(claims, revocations)) throw new Error("Revoked session token")
}
