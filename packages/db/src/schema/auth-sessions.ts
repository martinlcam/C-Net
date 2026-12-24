import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core"

/**
 * Every sign-in since session revocation came in: the `sid` claim the web stamps into the
 * session JWT, and who it belongs to. Revoking one sets revoked_at; the API and the web refuse
 * a token whose sid is revoked (packages/core/src/auth/revocation.ts).
 */
export const authSessions = pgTable(
  "auth_sessions",
  {
    sid: text("sid").primaryKey(),
    email: text("email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => ({
    emailIdx: index("auth_sessions_email_idx").on(table.email),
    revokedIdx: index("auth_sessions_revoked_idx").on(table.revokedAt),
  })
)

/**
 * "Sign out everywhere" for an email: any of its tokens issued at or before not_before is
 * refused. This is what ends a session from before the sid claim existed.
 */
export const authSessionCutoffs = pgTable("auth_session_cutoffs", {
  email: text("email").primaryKey(),
  notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
})
