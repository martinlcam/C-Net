import { sessionCookieNames } from "@cnet/core/access/session-cookie"
import { SHELF_COOKIE } from "@cnet/core/jackbox/seat"
import { isJackboxHost, jackboxEnabled } from "@cnet/core/jackbox/settings"
import { type NextRequest, NextResponse } from "next/server"
import {
  expireOldCookies,
  oldSessionCookies,
  SESSION_MOVE_PATH,
  wantsMove,
} from "@/lib/session-move"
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

function readRole(req: NextRequest): string | undefined {
  // Collect the session cookie, reassembling Auth.js chunks (name.0, name.1, ...).
  const chunks = req.cookies
    .getAll()
    .filter((c) => isSessionCookie(c.name))
    .sort((a, b) => a.name.localeCompare(b.name))
  const token = chunks.map((c) => c.value).join("")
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
 * The request header that hands a host's routing to next.config.js, whose `beforeFiles`
 * rewrites do the rewriting. This proxy does not rewrite itself: Next turns a loopback hostname
 * in `req.nextUrl` into `localhost`, so under `next start -H 127.0.0.1` a rewrite to
 * `req.nextUrl` no longer matches the server's own origin and Next proxies it as an external
 * URL, to localhost:3001 with `Host: localhost:3001`. The jackbox page then saw the wrong host
 * and redirected back to itself forever. A config rewrite is always internal and keeps the Host.
 *
 * The proxy sets or deletes it on every request it runs on, so a value a visitor sends is never
 * read; the rewrites skip the paths the proxy does not run on (`config.matcher`).
 */
export const HOST_ROUTE_HEADER = "x-cnet-host-route"
export type HostRoute = "invite" | "jackbox" | "jackbox-card"

/**
 * `invite.martin.cam/<id>` is served by the `/invite/<id>` route; the URL bar stays clean.
 * Only the root and single-segment paths map onto the feature; anything deeper gets the
 * same deliberately blank `/invite` page rather than Next's default 404 (next.config.js).
 */
function inviteRoute(req: NextRequest): HostRoute | null {
  const host = req.headers.get("host") ?? ""
  if (!host.startsWith(INVITE_HOST_PREFIX)) return null
  const { pathname } = req.nextUrl
  if (INVITE_PASSTHROUGH_PREFIXES.some((p) => pathname.startsWith(p))) return null
  if (STATIC_FILE_RE.test(pathname)) return null
  return "invite"
}

const JACKBOX_PASSTHROUGH_PREFIXES = ["/api/", "/_next/", "/robots.txt", "/sitemap.xml"]

/**
 * The bots that fetch a link to draw its preview: Facebook (and iMessage, which sends its
 * user agent), X, Slack, Discord, LinkedIn, WhatsApp, Telegram, Apple, Reddit, Bluesky, Mastodon,
 * Skype/Teams, Pinterest, Embedly and Iframely. Some heed robots.txt, which disallows /auth/,
 * where the hand-off redirect would land them, so they never saw the shelf's card.
 */
export const LINK_PREVIEW_BOT_RE =
  /facebookexternalhit|facebot|twitterbot|slackbot|discordbot|linkedinbot|whatsapp|telegrambot|applebot|redditbot|bluesky|mastodon|skypeuripreview|pinterest|embedly|iframely/i

/**
 * `jackbox.martin.cam` (any path) is served by the `/jackbox` shelf (next.config.js), as invite's
 * host is by `/invite`. The main sign-in cookie is host-only on martin.cam and never comes here;
 * the shelf host has its own shelf session cookie. A visitor without one goes to
 * martin.cam/jackbox/go with a 303, which signs them in there if need be and hands a one-time
 * code back to this host (docs/jackbox.md); a link-preview bot without one is shown the shelf's
 * card instead (app/jackbox/card). Off until the feature is configured (@cnet/core
 * jackbox/settings).
 */
function jackboxRoute(req: NextRequest): HostRoute | NextResponse | null {
  if (!jackboxEnabled() || !isJackboxHost(req.headers.get("host"))) return null
  const { pathname } = req.nextUrl
  if (JACKBOX_PASSTHROUGH_PREFIXES.some((p) => pathname.startsWith(p))) return null
  if (STATIC_FILE_RE.test(pathname)) return null

  if (!req.cookies.get(SHELF_COOKIE)?.value) {
    // A preview bot gets the static card page (app/jackbox/card) in place of the redirect. A
    // browser that claims to be one gets that and nothing more: no shelf, no session.
    const reading = req.method === "GET" || req.method === "HEAD"
    if (reading && LINK_PREVIEW_BOT_RE.test(req.headers.get("user-agent") ?? "")) {
      return "jackbox-card"
    }
    return NextResponse.redirect(`${SITE_URL}/jackbox/go`, 303)
  }
  return "jackbox"
}

/* Passes the request on with HOST_ROUTE_HEADER set to `route`, or removed when it is null. */
function routeTo(req: NextRequest, route: HostRoute | null): NextResponse {
  if (route === null && !req.headers.has(HOST_ROUTE_HEADER)) return NextResponse.next()
  const headers = new Headers(req.headers)
  if (route === null) headers.delete(HOST_ROUTE_HEADER)
  else headers.set(HOST_ROUTE_HEADER, route)
  return NextResponse.next({ request: { headers } })
}

/**
 * A page load with an old sign-in cookie and no __Host- one, before the move's end date: off to
 * the route that checks the token and moves it (lib/session-move.ts), then back here. Only for
 * GET and HEAD outside /api/, so no body is lost and the route never sends itself there.
 */
function sessionMoveRedirect(req: NextRequest, cookie: string | null): NextResponse | null {
  if (req.method !== "GET" && req.method !== "HEAD") return null
  const { pathname, search } = req.nextUrl
  if (pathname.startsWith("/api/")) return null
  if (!wantsMove(cookie, req.headers.get("host"), SITE_URL, Date.now())) return null
  const target = new URL(SESSION_MOVE_PATH, SITE_URL)
  target.searchParams.set("next", `${pathname}${search}`)
  return NextResponse.redirect(target, 307)
}

export default function proxy(req: NextRequest) {
  const route = inviteRoute(req) ?? jackboxRoute(req)
  if (route instanceof NextResponse) return route
  if (route) return routeTo(req, route)

  const cookie = req.headers.get("cookie")
  const move = sessionMoveRedirect(req, cookie)
  if (move) return move
  // Old cookies that are not to be moved (a __Host- one is there, or the end date has passed)
  // are expired here. While a move is still wanted (a POST, an /api/ call), they are left for it.
  const old = wantsMove(cookie, req.headers.get("host"), SITE_URL, Date.now())
    ? []
    : oldSessionCookies(cookie, req.headers.get("host"), SITE_URL)
  const { pathname } = req.nextUrl
  if (readRole(req) === "storage" && isSuperOnlyRoute(pathname)) {
    return expireOldCookies(NextResponse.redirect(new URL(STORAGE_LANDING, req.url)), old)
  }
  return expireOldCookies(routeTo(req, null), old)
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
}
