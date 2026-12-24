import { and, desc, eq, gt, isNotNull, isNull } from "drizzle-orm"
import type { Database } from "./client"
import { authSessionCutoffs, authSessions } from "./schema/auth-sessions"

/*
 * Reads and writes for session revocation (packages/core/src/auth/revocation.ts has the rule).
 * Emails are stored lower-case.
 */

const lower = (email: string) => email.trim().toLowerCase()

export type SessionRow = {
  sid: string
  email: string
  createdAt: Date
  revokedAt: Date | null
}

/** Record a sign-in's session id. */
export async function recordAuthSession(db: Database, sid: string, email: string): Promise<void> {
  await db
    .insert(authSessions)
    .values({ sid, email: lower(email) })
    .onConflictDoNothing()
}

/** What is revoked: sids revoked, and cutoffs made, after `since`. */
export async function loadRevocations(
  db: Database,
  since: Date
): Promise<{ sids: Set<string>; cutoffs: Map<string, number> }> {
  const [revoked, cutoffs] = await Promise.all([
    db
      .select({ sid: authSessions.sid })
      .from(authSessions)
      .where(and(isNotNull(authSessions.revokedAt), gt(authSessions.revokedAt, since))),
    db.select().from(authSessionCutoffs).where(gt(authSessionCutoffs.notBefore, since)),
  ])
  return {
    sids: new Set(revoked.map((r) => r.sid)),
    cutoffs: new Map(cutoffs.map((c) => [c.email, Math.floor(c.notBefore.getTime() / 1000)])),
  }
}

/** Sessions, newest first; one email's, or everyone's. */
export async function listAuthSessions(db: Database, email?: string): Promise<SessionRow[]> {
  const query = db.select().from(authSessions)
  const rows = await (email ? query.where(eq(authSessions.email, lower(email))) : query)
    .orderBy(desc(authSessions.createdAt))
    .limit(500)
  return rows
}

/** Every email's "signed out everywhere" time. */
export async function listCutoffs(db: Database): Promise<{ email: string; notBefore: Date }[]> {
  return db.select().from(authSessionCutoffs)
}

/** Revoke one session. False if there is no such sid, or it was revoked already. */
export async function revokeAuthSession(db: Database, sid: string, at: Date): Promise<boolean> {
  const rows = await db
    .update(authSessions)
    .set({ revokedAt: at })
    .where(and(eq(authSessions.sid, sid), isNull(authSessions.revokedAt)))
    .returning({ sid: authSessions.sid })
  return rows.length > 0
}

/**
 * Sign an email out everywhere: a cutoff at `at`, which also ends tokens from before the sid
 * claim, and every recorded session of it marked revoked. Returns how many were marked.
 */
export async function revokeAllForEmail(db: Database, email: string, at: Date): Promise<number> {
  const who = lower(email)
  return db.transaction(async (tx) => {
    await tx
      .insert(authSessionCutoffs)
      .values({ email: who, notBefore: at })
      .onConflictDoUpdate({ target: authSessionCutoffs.email, set: { notBefore: at } })
    const rows = await tx
      .update(authSessions)
      .set({ revokedAt: at })
      .where(and(eq(authSessions.email, who), isNull(authSessions.revokedAt)))
      .returning({ sid: authSessions.sid })
    return rows.length
  })
}
