import { verifySessionToken } from "@cnet/core"
import { db, listAuthSessions, listCutoffs, revokeAllForEmail, revokeAuthSession } from "@cnet/db"
import type { Request as ExpressRequest } from "express"
import { Body, Controller, Get, Post, Query, Request, Route, Security } from "tsoa"
import { refreshRevocations } from "../lib/revocations"
import { extractToken } from "../middleware/auth.middleware"
import { HttpError } from "../middleware/error.middleware"

type SessionDto = {
  sid: string
  email: string
  createdAt: string
  revokedAt: string | null
  /** The session this request came with. */
  current: boolean
}
type SessionList = {
  sessions: SessionDto[]
  /** Per email, when it was last signed out everywhere: tokens issued until then are refused. */
  signedOutEverywhere: { email: string; at: string }[]
}
type RevokeBody = { sid: string }
type RevokeAllBody = { email: string }

const EMAIL_MAX = 320

function currentSid(req: ExpressRequest): string | undefined {
  const token = extractToken(req)
  if (!token) return undefined
  try {
    return verifySessionToken(token).claims.sid
  } catch {
    return undefined
  }
}

/**
 * Session revocation, for the superuser (packages/core/src/auth/revocation.ts). Sign-ins since
 * this came in each have a session id and can be ended one at a time; "sign out everywhere"
 * ends every session of an email, including those from before session ids existed. Both take
 * effect on the API at once and on the web and the stream authz within about 5 s.
 */
@Route("auth/sessions")
@Security("jwt", ["superuser"])
export class SessionsController extends Controller {
  /** GET /auth/sessions?email=: recorded sessions, newest first (500 at most). */
  @Get()
  public async list(@Request() req: ExpressRequest, @Query() email?: string): Promise<SessionList> {
    const mine = currentSid(req)
    const [rows, cutoffs] = await Promise.all([listAuthSessions(db, email), listCutoffs(db)])
    return {
      sessions: rows.map((r) => ({
        sid: r.sid,
        email: r.email,
        createdAt: r.createdAt.toISOString(),
        revokedAt: r.revokedAt?.toISOString() ?? null,
        current: r.sid === mine,
      })),
      signedOutEverywhere: cutoffs.map((c) => ({ email: c.email, at: c.notBefore.toISOString() })),
    }
  }

  /** POST /auth/sessions/revoke {sid}: end one session; 404 if there is none to end. */
  @Post("revoke")
  public async revoke(@Body() body: RevokeBody): Promise<{ revoked: true }> {
    const sid = typeof body.sid === "string" ? body.sid.trim() : ""
    if (!sid) throw new HttpError(400, "sid is required")
    if (!(await revokeAuthSession(db, sid, new Date()))) {
      throw new HttpError(404, "No such session, or it was already revoked")
    }
    await refreshRevocations()
    return { revoked: true }
  }

  /** POST /auth/sessions/revoke-all {email}: sign the email out everywhere. */
  @Post("revoke-all")
  public async revokeAll(@Body() body: RevokeAllBody): Promise<{ revoked: number }> {
    const email = typeof body.email === "string" ? body.email.trim() : ""
    if (!email || email.length > EMAIL_MAX || !email.includes("@")) {
      throw new HttpError(400, "A valid email is required")
    }
    const revoked = await revokeAllForEmail(db, email, new Date())
    await refreshRevocations()
    return { revoked }
  }
}
