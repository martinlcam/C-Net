import { isEmailAuthorized } from "@cnet/core/access/allowlist"
import { HOST_SESSION_COOKIE } from "@cnet/core/access/session-cookie"
import { type NextRequest, NextResponse } from "next/server"
import { expireOldCookies, oldSessionCookies, safeNext, wantsMove } from "@/lib/session-move"
import { movableToken } from "@/lib/session-move-check"
import { dbSessionDeps } from "@/lib/session-revocation"
import { SITE_URL } from "@/lib/site"

export const dynamic = "force-dynamic"

/*
 * The proxy sends a GET here when it carries an old sign-in cookie and no __Host- one, before
 * the move's end date (lib/session-move.ts). A token that passes lib/session-move-check.ts is
 * copied into __Host-cnet.session-token with the life it has left; the old cookies are expired
 * either way, so this runs once per browser; and the browser goes back where it was going.
 */
export async function GET(req: NextRequest) {
  const cookie = req.headers.get("cookie")
  const host = req.headers.get("host")
  const res = NextResponse.redirect(
    new URL(safeNext(req.nextUrl.searchParams.get("next")), SITE_URL),
    303
  )
  res.headers.set("Cache-Control", "no-store")
  res.headers.set("Referrer-Policy", "no-referrer")

  if (wantsMove(cookie, host, SITE_URL, Date.now())) {
    const moved = await movableToken(cookie, Date.now(), {
      secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
      isAllowed: isEmailAuthorized,
      revocations: dbSessionDeps().revocations,
    })
    if (moved) {
      res.cookies.set(HOST_SESSION_COOKIE, moved.value, {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        maxAge: moved.maxAge,
      })
    }
  }
  return expireOldCookies(res, oldSessionCookies(cookie, host, SITE_URL))
}
