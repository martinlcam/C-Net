/*
 * Revoking sessions. A session is a 30-day JWT (re-signed whenever next-auth refreshes it), so
 * revoking means refusing a token that still verifies. Two ways in:
 *
 * - by session id: every sign-in since this came in carries a `sid` claim, recorded in
 *   auth_sessions; revoking one sid ends that browser's session and no other.
 * - by email ("sign out everywhere"): a cutoff time; any token for the email issued at or
 *   before it is refused. This is how a session from before the sid claim is ended.
 *
 * Revocations are read from Postgres and cached for a few seconds (RevocationCache), so the
 * check itself is synchronous and costs nothing per request. A revoked sid or a cutoff is
 * forgotten 31 days after it was made: by then every token it could match has expired, because
 * a revoked token is never refreshed (the check runs before next-auth re-signs it).
 */

/** What is revoked: sids, and per-email cutoffs in epoch seconds. */
export type Revocations = {
  sids: ReadonlySet<string>
  cutoffs: ReadonlyMap<string, number>
}

/** The claims of a verified session token that revocation looks at. */
export type RevocableClaims = {
  email?: unknown
  sid?: unknown
  iat?: unknown
}

/** How long a revocation is kept: longer than a token can live after its last refresh. */
export const REVOCATION_KEEP_MS = 31 * 24 * 60 * 60 * 1000

export const EMPTY_REVOCATIONS: Revocations = { sids: new Set(), cutoffs: new Map() }

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

/** Whether a verified token has been revoked. */
export function isRevoked(claims: RevocableClaims, revocations: Revocations): boolean {
  if (typeof claims.sid === "string" && revocations.sids.has(claims.sid)) return true
  if (typeof claims.email !== "string") return false
  const cutoff = revocations.cutoffs.get(normalizeEmail(claims.email))
  if (cutoff === undefined) return false
  // A token without iat cannot show it is newer than the cutoff.
  return typeof claims.iat !== "number" || claims.iat <= cutoff
}

type Clock = () => number

/**
 * The revocations, loaded with `load` and kept for `ttlMs`. A failed load keeps the last good
 * list: revocations are only ever added through the same database, so while it cannot be read
 * none can be made either. Before the first good load `current()` is null, and the caller
 * decides what that means (the API refuses; see apps/api/src/lib/revocations.ts).
 */
export class RevocationCache {
  private value: Revocations | null = null
  private loadedAt = 0
  private inflight: Promise<void> | null = null
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(
    private readonly load: () => Promise<Revocations>,
    private readonly ttlMs = 5_000,
    private readonly now: Clock = Date.now,
    private readonly log: (message: string) => void = (m) => console.error(m)
  ) {}

  /** The list as last loaded, or null if it never has been. */
  current(): Revocations | null {
    return this.value
  }

  /** Load now; concurrent callers share one load. */
  refresh(): Promise<void> {
    if (!this.inflight) {
      this.inflight = this.load()
        .then((value) => {
          this.value = value
          this.loadedAt = this.now()
        })
        .catch((error: unknown) => {
          this.log(`Session revocations could not be loaded: ${String(error)}`)
        })
        .finally(() => {
          this.inflight = null
        })
    }
    return this.inflight
  }

  /** The list, loaded again first if it is older than the TTL. */
  async fresh(): Promise<Revocations | null> {
    if (this.value === null || this.now() - this.loadedAt >= this.ttlMs) await this.refresh()
    return this.value
  }

  /** Keep the list fresh in the background, for a synchronous check (the API). */
  start(): Promise<void> {
    if (!this.timer) {
      this.timer = setInterval(() => void this.refresh(), this.ttlMs)
      this.timer.unref?.()
    }
    return this.refresh()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }
}
