/*
 * Which page origins may drive the API and open the realtime sockets.
 *
 * The session cookie goes with any request a browser makes to martin.cam, whichever page made
 * it. CORS only decides whether that page may read the answer; it does not stop the request
 * from running. So the API and the realtime server look at what the browser says about where
 * a request came from (`Sec-Fetch-Site`, `Origin`) and refuse the ones that came from a page
 * that is not one of C-Net's own, before anything else runs.
 */

/** C-Net's own pages in production. `www` only redirects today, but is listed so it may serve. */
export const DEFAULT_PAGE_ORIGINS = [
  "https://martin.cam",
  "https://www.martin.cam",
  "https://invite.martin.cam",
  "https://jackbox.martin.cam",
]

/** The web app's dev server, as the API's CORS settings already name it. */
export const DEV_PAGE_ORIGINS = ["http://localhost:3001", "http://127.0.0.1:3001"]

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

type Env = Record<string, string | undefined>

const isDev = (env: Env) => env.NODE_ENV === "development"

/** Without the trailing slashes, by a scan from the end: linear, however many there are. */
function trimTrailingSlashes(s: string): string {
  let end = s.length
  while (end > 0 && s.charCodeAt(end - 1) === 47) end--
  return s.slice(0, end)
}

function list(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((s) => trimTrailingSlashes(s.trim()))
    .filter(Boolean)
}

/**
 * The allowed page origins: `ALLOWED_PAGE_ORIGINS` when it is set, otherwise C-Net's own
 * hostnames. Every `CORS_ORIGIN` entry is added either way, because a page the API already lets
 * read its answers with credentials must not then be refused. In development the dev server's
 * origins are added too.
 */
export function allowedPageOrigins(env: Env = process.env): Set<string> {
  const configured = list(env.ALLOWED_PAGE_ORIGINS)
  const origins = new Set(configured.length > 0 ? configured : DEFAULT_PAGE_ORIGINS)
  for (const o of list(env.CORS_ORIGIN)) origins.add(o)
  if (isDev(env)) for (const o of DEV_PAGE_ORIGINS) origins.add(o)
  return origins
}

/**
 * A dev server reached by its LAN address (a phone on the home network), which the API's CORS
 * already accepts in development. Never in production.
 */
export function isPrivateLanDevOrigin(origin: string, env: Env = process.env): boolean {
  if (!isDev(env)) return false
  try {
    const u = new URL(origin)
    if (u.port !== "3001") return false
    if (u.protocol !== "http:" && u.protocol !== "https:") return false
    const h = u.hostname
    if (h === "localhost" || h === "127.0.0.1") return true
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(h)) return true
    return false
  } catch {
    return false
  }
}

export function isAllowedPageOrigin(
  origin: string | undefined | null,
  allowed: Set<string>,
  env: Env = process.env
): boolean {
  if (!origin) return false
  return allowed.has(origin) || isPrivateLanDevOrigin(origin, env)
}

export type RequestFacts = {
  method: string
  origin?: string | null
  secFetchSite?: string | null
  secFetchMode?: string | null
  secFetchDest?: string | null
}

export type GateDecision = { allow: true } | { allow: false; reason: string }

/**
 * Whether the API should run a request, from what the browser said about it.
 *
 * - `same-origin` (a C-Net page calling its own `/svc`) and `none` (typed or bookmarked) run.
 * - `same-site` and `cross-site` run only from an allowed page, reads included: a page on
 *   another martin.cam host is the same site, so cookies alone would let it act and read.
 *   The one exception is a top-level GET navigation (a link to a `/svc` URL followed from
 *   elsewhere): its answer goes to the person, not to the page that linked it.
 * - No `Sec-Fetch-Site` at all is a server-to-server caller (curl, cron, Doku, a health check)
 *   or a browser too old to send it. It runs, unless it is a write that names a foreign
 *   `Origin`: nothing legitimate does that.
 */
export function decideOrigin(
  req: RequestFacts,
  allowed: Set<string>,
  env: Env = process.env
): GateDecision {
  const sfs = req.secFetchSite?.toLowerCase()
  const method = req.method.toUpperCase()
  const fromAllowed = isAllowedPageOrigin(req.origin, allowed, env)

  if (sfs === "same-origin" || sfs === "none") return { allow: true }
  if (sfs === "same-site" || sfs === "cross-site") {
    if (fromAllowed) return { allow: true }
    const topLevelRead =
      (method === "GET" || method === "HEAD") &&
      req.secFetchMode === "navigate" &&
      req.secFetchDest === "document"
    if (topLevelRead) return { allow: true }
    return { allow: false, reason: `${sfs} request from a page that is not C-Net's` }
  }
  if (sfs) return { allow: false, reason: "unknown Sec-Fetch-Site" }
  if (!SAFE_METHODS.has(method) && req.origin && !fromAllowed) {
    return { allow: false, reason: "write from a page that is not C-Net's" }
  }
  return { allow: true }
}

/**
 * Whether the realtime server should accept a WebSocket upgrade. Browsers always send `Origin`
 * on a WebSocket handshake, so a missing one is a non-browser client (the bridge's fake
 * publisher, wscat), which is let through as before; its topic's own token still applies.
 */
export function wsOriginAllowed(
  origin: string | undefined | null,
  allowed: Set<string>,
  env: Env = process.env
): boolean {
  if (!origin) return true
  return isAllowedPageOrigin(origin, allowed, env)
}
