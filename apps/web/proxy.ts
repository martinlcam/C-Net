import { HOST_SESSION_COOKIE, sessionCookieNames } from "@cnet/core/access/session-cookie"
import { SHELF_COOKIE } from "@cnet/core/jackbox/seat"
import { isJackboxHost, jackboxEnabled } from "@cnet/core/jackbox/settings"
import { type NextRequest, NextResponse } from "next/server"
import { planSessionMove, type SessionMove } from "@/lib/session-move"
import { SITE_URL } from "@/lib/site"

// Edge-safe storage-role guard.
//
// The Vault is enforced server-side: the API returns 401 for unauthenticated
// requests and server components/layouts enforce authorization. This proxy
// (Next 16's replacement for the `middleware` file convention) only provides the
// UX redirect that keeps "storage"-role users off admin/settings routes
// (overview, proxmox, monitoring, and vault remain accessible).
//
// It deliberately does NOT import the auth config: that config overrides the JWT
// codec with `jsonwebtoken`, which pulls Node's `crypto` and the full auth setup
// into every request. Instead we read the role from the session JWT payload
// WITHOUT verifying its signature. That is sufficient for a redirect (forging a
// token only changes what UI a user is steered to; the API/layouts still
// authorize every action) and keeps the proxy dependency-free. Anything
// unexpected fails open, so site availability never depends on this guard.

// The names the session is read from (lib/auth.config.ts); an older cookie that is no longer
// read must not steer anyone here either. Auth.js may split one into name.0, name.1, ...
const isSessionCookie = (name: string) =>
  sessionCookieNames().some((n) => name === n || name.startsWith(`${n}.`))
const STORAGE_LANDING = "/cnet/dashboard/files"

const SUPER_ONLY_PREFIXES = ["/cnet/dashboard/settings", "/cnet/dashboard/admin"]

function b64urlDecode(segment: string): string {
  const b64 = segment.replace(/-/g, "+").replace(/_/g, "/")
  const binary = atob(b64)
  const bytes = Uint8Array.from(binary, (ch) => ch.codePointAt(0) ?? 0)
  return new TextDecoder().decode(bytes)
}

function readRole(req: NextRequest, plan: SessionMove | null): string | undefined {
  // Collect the session cookie, reassembling Auth.js chunks (name.0, name.1, ...).
  const chunks = req.cookies
    .getAll()
    .filter((c) => isSessionCookie(c.name))
    .sort((a, b) => a.name.localeCompare(b.name))
  const token = plan?.move?.value ?? chunks.map((c) => c.value).join("")
  if (!token) return undefined
  const payload = token.split(".")[1]
  if (!payload) return undefined
  try {
    const claims = JSON.parse(b64urlDecode(payload)) as { role?: unknown }
    return typeof claims.role === "string" ? claims.role : undefined
  } catch {
    return undefined
  }
}

function isSuperOnlyRoute(pathname: string): boolean {
  return SUPER_ONLY_PREFIXES.some((p) => pathname.startsWith(p))
}

const INVITE_HOST_PREFIX = "invite."

// Paths the invite host must still serve as themselves: next-auth's session endpoint
// (SessionProvider fetches it on every page), Next's own assets, and the crawler files.
const INVITE_PASSTHROUGH_PREFIXES = ["/invite", "/api/", "/_next/", "/robots.txt", "/sitemap.xml"]
// Anything with a file extension is a static file from /public (fonts, images). Rewriting
// those to the invite page silently replaced the Satoshi woff2 with HTML.
const STATIC_FILE_RE = /\.[a-z0-9]+$/i

/**
 * `invite.martin.cam/<id>` is served by the `/invite/<id>` route; the URL bar stays clean.
 * Only the root and single-segment paths map onto the feature; anything deeper gets the
 * same deliberately blank `/invite` page rather than Next's default 404.
 */
function inviteRewrite(req: NextRequest): NextResponse | null {
  const host = req.headers.get("host") ?? ""
  if (!host.startsWith(INVITE_HOST_PREFIX)) return null
  const { pathname } = req.nextUrl
  if (INVITE_PASSTHROUGH_PREFIXES.some((p) => pathname.startsWith(p))) return null
  if (STATIC_FILE_RE.test(pathname)) return null

  const segments = pathname.split("/").filter(Boolean)
  const target = req.nextUrl.clone()
  target.pathname = segments.length === 1 ? `/invite/${segments[0]}` : "/invite"
  return NextResponse.rewrite(target)
}

const JACKBOX_PASSTHROUGH_PREFIXES = ["/api/", "/_next/", "/robots.txt", "/sitemap.xml"]

/**
 * `jackbox.martin.cam` (any path) is served by the `/jackbox` shelf, as invite's host is by
 * `/invite`. The main sign-in cookie is host-only on martin.cam and never comes here; the shelf
 * host has its own shelf session cookie. A visitor without one goes to martin.cam/jackbox/go
 * with a 303, which signs them in there if need be and hands a one-time code back to this host
 * (docs/jackbox.md). Off until the feature is configured (@cnet/core jackbox/settings).
 */
function jackboxRoute(req: NextRequest): NextResponse | null {
  if (!jackboxEnabled() || !isJackboxHost(req.headers.get("host"))) return null
  const { pathname } = req.nextUrl
  if (JACKBOX_PASSTHROUGH_PREFIXES.some((p) => pathname.startsWith(p))) return null
  if (STATIC_FILE_RE.test(pathname)) return null

  if (!req.cookies.get(SHELF_COOKIE)?.value) {
    return NextResponse.redirect(`${SITE_URL}/jackbox/go`, 303)
  }
  const target = req.nextUrl.clone()
  target.pathname = "/jackbox"
  return NextResponse.rewrite(target)
}

/** The request with the moved sign-in in its Cookie header, so this page is signed in too. */
function forwardedHeaders(req: NextRequest, plan: SessionMove | null): Headers | undefined {
  if (!plan?.move) return undefined
  const headers = new Headers(req.headers)
  headers.set("cookie", plan.cookieHeader)
  return headers
}

/** Set the moved sign-in and expire the old cookies on the answer (lib/session-move.ts). */
function applySessionMove(res: NextResponse, plan: SessionMove | null): NextResponse {
  if (!plan) return res
  if (plan.move) {
    res.cookies.set(HOST_SESSION_COOKIE, plan.move.value, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: plan.move.maxAge,
    })
  }
  for (const old of plan.expire) {
    res.cookies.set(old.name, "", {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      ...(old.domain ? { domain: old.domain } : {}),
    })
  }
  return res
}

export default function proxy(req: NextRequest) {
  const rewritten = inviteRewrite(req) ?? jackboxRoute(req)
  if (rewritten) return rewritten

  const plan = planSessionMove(
    req.headers.get("cookie"),
    req.headers.get("host"),
    SITE_URL,
    Math.floor(Date.now() / 1000)
  )
  const { pathname } = req.nextUrl
  if (readRole(req, plan) === "storage" && isSuperOnlyRoute(pathname)) {
    return applySessionMove(NextResponse.redirect(new URL(STORAGE_LANDING, req.url)), plan)
  }
  const headers = forwardedHeaders(req, plan)
  return applySessionMove(
    headers ? NextResponse.next({ request: { headers } }) : NextResponse.next(),
    plan
  )
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
}
