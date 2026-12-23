import { sessionCookieDomain } from "@cnet/core/access/session-cookie"
import { isJackboxHost, jackboxEnabled } from "@cnet/core/jackbox/settings"
import { type NextRequest, NextResponse } from "next/server"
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

// With AUTH_COOKIE_DOMAIN set the session cookie is __Secure-cnet.session-token; the old
// authjs one is left unread (lib/auth.config.ts), so it must not steer anyone here either.
const sessionCookieFragment = () =>
  sessionCookieDomain() ? "cnet.session-token" : "authjs.session-token"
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
    .filter((c) => c.name.includes(sessionCookieFragment()))
    .sort((a, b) => a.name.localeCompare(b.name))
  if (chunks.length === 0) return undefined
  const payload = chunks
    .map((c) => c.value)
    .join("")
    .split(".")[1]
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
 * `/invite`. A visitor with no session cookie at all goes straight to the one sign-in on
 * martin.cam, with a 303; once signed in, `/jackbox/go` there sends them back. Off until the
 * feature is configured (@cnet/core jackbox/settings).
 */
function jackboxRoute(req: NextRequest): NextResponse | null {
  if (!jackboxEnabled() || !isJackboxHost(req.headers.get("host"))) return null
  const { pathname } = req.nextUrl
  if (JACKBOX_PASSTHROUGH_PREFIXES.some((p) => pathname.startsWith(p))) return null
  if (STATIC_FILE_RE.test(pathname)) return null

  const signedIn = req.cookies.getAll().some((c) => c.name.includes(sessionCookieFragment()))
  if (!signedIn) {
    return NextResponse.redirect(`${SITE_URL}/auth/signin?callbackUrl=/jackbox/go`, 303)
  }
  const target = req.nextUrl.clone()
  target.pathname = "/jackbox"
  return NextResponse.rewrite(target)
}

export default function proxy(req: NextRequest) {
  const rewritten = inviteRewrite(req) ?? jackboxRoute(req)
  if (rewritten) return rewritten

  const { pathname } = req.nextUrl
  if (readRole(req) === "storage" && isSuperOnlyRoute(pathname)) {
    return NextResponse.redirect(new URL(STORAGE_LANDING, req.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
}
