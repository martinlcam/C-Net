import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match"
import { matchHas } from "next/dist/shared/lib/router/utils/prepare-destination"
import { getRelativeURL } from "next/dist/shared/lib/router/utils/relativize-url"
import { NextRequest } from "next/server"
import { movingAllowed } from "./lib/session-move"
import proxy, { config, HOST_ROUTE_HEADER } from "./proxy"

const KEYS = ["JACKBOX_CMD_SECRET", "JACKBOX_SEAT_SECRET", "JACKBOX_URL"] as const
const saved: Record<string, string | undefined> = {}

// Where `next start -H 127.0.0.1 -p 3001` sees itself. Next hands the proxy a request whose URL
// names that origin but whose `nextUrl` says localhost instead (next/dist/server/web/next-url.js).
const ORIGIN = "http://127.0.0.1:3001"

// A main-site sign-in cookie, which the shelf host does not take, and the shelf's own session.
const SESSION = "__Host-cnet.session-token=x.e30.y"
const SHELF = "__Host-jbx-shelf=x.y"

function request(url: string, cookie?: string) {
  const u = new URL(url)
  return new NextRequest(url, {
    headers: { host: u.host, ...(cookie ? { cookie } : {}) },
  })
}

type Rewrite = { source: string; has: Parameters<typeof matchHas>[2]; destination: string }

// next.config.js is plain JS, which this package's tsc does not read; its rewrites are typed here.
const configPath: string = "./next.config.js"
const { hostRouteRewrites } = (await import(configPath)) as { hostRouteRewrites: Rewrite[] }

const nodeRequest = (headers: Record<string, string>) =>
  ({ headers }) as unknown as Parameters<typeof matchHas>[0]

type Served =
  | { redirect: string; status: number }
  | { external: string }
  | { path: string; host: string | null; routedTo: string | null }

/*
 * What Next does with a request after the proxy, as next start runs it: a redirect is sent; a
 * rewrite to anything but the server's own origin is proxied out as an external URL (the bug
 * that looped the jackbox host); the proxy's request headers replace the visitor's; then the
 * `beforeFiles` rewrites from next.config.js pick the route the page is served from.
 */
function serve(path: string, host: string, cookie?: string, extra: Record<string, string> = {}) {
  const req = new NextRequest(`${ORIGIN}${path}`, {
    headers: { host, ...(cookie ? { cookie } : {}), ...extra },
  })
  const res = proxy(req)
  const location = res.headers.get("location")
  if (location) return { redirect: location, status: res.status } satisfies Served

  const rewrite = res.headers.get("x-middleware-rewrite")
  if (rewrite && !getRelativeURL(rewrite, `${ORIGIN}${path}`).startsWith("/")) {
    return { external: rewrite } satisfies Served
  }

  const headers = new Headers(req.headers)
  const overridden = res.headers.get("x-middleware-override-headers")
  if (overridden !== null) {
    const keep = new Set(overridden.split(",").map((k) => k.trim()))
    for (const key of [...headers.keys()]) if (!keep.has(key)) headers.delete(key)
    for (const key of keep) {
      const value = res.headers.get(`x-middleware-request-${key}`)
      if (value === null) headers.delete(key)
      else headers.set(key, value)
    }
  }

  const pathname = rewrite ?? path
  const nodeReq = nodeRequest(Object.fromEntries(headers))
  for (const rule of hostRouteRewrites) {
    const params = getPathMatch(rule.source, { removeUnnamedParams: true })(pathname)
    if (!params || !matchHas(nodeReq, {}, rule.has)) continue
    const target = rule.destination.replace(/:(\w+)/g, (_m, k: string) => String(params[k]))
    return {
      path: target,
      host: headers.get("host"),
      routedTo: headers.get(HOST_ROUTE_HEADER),
    } satisfies Served
  }
  return { path: pathname, host: headers.get("host"), routedTo: headers.get(HOST_ROUTE_HEADER) }
}

/* A JWT-shaped value whose payload says it expires at `exp` (epoch seconds); unsigned. */
const jwtLike = (exp: number) =>
  `h.${Buffer.from(JSON.stringify({ exp, role: "super" })).toString("base64url")}.s`

describe("proxy: the jackbox host", () => {
  beforeEach(() => {
    for (const k of KEYS) saved[k] = process.env[k]
    process.env.JACKBOX_CMD_SECRET = "secret"
    process.env.JACKBOX_SEAT_SECRET = "seat-secret"
    Reflect.deleteProperty(process.env, "JACKBOX_URL")
  })

  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) Reflect.deleteProperty(process.env, k)
      else process.env[k] = saved[k]
    }
  })

  test("a visitor with no shelf session goes to the main site's hand-off with a 303", () => {
    const res = serve("/", "jackbox.martin.cam")
    expect(res).toMatchObject({ status: 303 })
    expect((res as { redirect: string }).redirect).toEndWith("/jackbox/go")
  })

  test("a main-site sign-in cookie, old or new, does not count on the shelf host", () => {
    for (const cookie of [
      "__Host-cnet.session-token=x",
      "__Secure-cnet.session-token=x",
      "__Secure-authjs.session-token=x",
    ]) {
      expect(serve("/", "jackbox.martin.cam", cookie)).toMatchObject({ status: 303 })
    }
  })

  // The loop of PR #51: the shelf was proxied out to localhost:3001 and saw that as its host.
  test("a visitor with a shelf session gets the shelf, under next start -H 127.0.0.1", () => {
    for (const path of ["/", "/anything", "/jackbox/go", "/jackbox"]) {
      expect(serve(path, "jackbox.martin.cam", SHELF)).toEqual({
        path: "/jackbox",
        host: "jackbox.martin.cam",
        routedTo: "jackbox",
      })
    }
  })

  test("the proxy never rewrites to a URL Next would proxy out", () => {
    for (const host of ["jackbox.martin.cam", "invite.martin.cam", "martin.cam"]) {
      const cookie = `${SESSION}; ${SHELF}`
      expect(
        proxy(new NextRequest(`${ORIGIN}/abc`, { headers: { host, cookie } })).headers.get(
          "x-middleware-rewrite"
        )
      ).toBeNull()
    }
  })

  test("next-auth, Next's assets, crawler files and static files pass through", () => {
    for (const path of [
      "/api/auth/session",
      "/_next/webpack-hmr",
      "/robots.txt",
      "/fonts/a.woff2",
    ]) {
      expect(serve(path, "jackbox.martin.cam")).toEqual({
        path,
        host: "jackbox.martin.cam",
        routedTo: null,
      })
    }
  })

  test("off until both secrets are set: the jackbox host is not routed", () => {
    Reflect.deleteProperty(process.env, "JACKBOX_SEAT_SECRET")
    expect(serve("/", "jackbox.martin.cam", SHELF)).toEqual({
      path: "/",
      host: "jackbox.martin.cam",
      routedTo: null,
    })
  })

  test("a route header sent by a visitor is dropped wherever the proxy runs", () => {
    for (const forged of ["jackbox", "invite"]) {
      expect(serve("/", "martin.cam", SESSION, { [HOST_ROUTE_HEADER]: forged })).toEqual({
        path: "/",
        host: "martin.cam",
        routedTo: null,
      })
      expect(serve("/abc", "invite.martin.cam", SESSION, { [HOST_ROUTE_HEADER]: forged })).toEqual({
        path: "/invite/abc",
        host: "invite.martin.cam",
        routedTo: "invite",
      })
    }
  })

  test("the rewrites skip every path the proxy does not run on", () => {
    const skipped = ["/_next/static/chunks/a.js", "/_next/image", "/favicon.ico"]
    const matcher = new RegExp(`^${config.matcher[0].replace("/(", "/(?:")}$`)
    for (const path of skipped) {
      expect(matcher.test(path)).toBe(false)
      for (const route of ["jackbox", "invite"]) {
        const nodeReq = nodeRequest({ [HOST_ROUTE_HEADER]: route })
        const hit = hostRouteRewrites.some(
          (rule) =>
            getPathMatch(rule.source, { removeUnnamedParams: true })(path) &&
            matchHas(nodeReq, {}, rule.has)
        )
        expect(hit).toBe(false)
      }
    }
  })

  test("martin.cam is unchanged and invite keeps its routes", () => {
    expect(serve("/", "martin.cam")).toEqual({ path: "/", host: "martin.cam", routedTo: null })
    expect(serve("/abc", "invite.martin.cam")).toMatchObject({
      path: "/invite/abc",
      host: "invite.martin.cam",
    })
    expect(serve("/", "invite.martin.cam")).toMatchObject({ path: "/invite" })
    expect(serve("/a/b", "invite.martin.cam")).toMatchObject({ path: "/invite" })
    expect(serve("/invite/abc", "invite.martin.cam")).toMatchObject({
      path: "/invite/abc",
      routedTo: null,
    })
    expect(serve("/fonts/a.woff2", "invite.martin.cam")).toMatchObject({
      path: "/fonts/a.woff2",
      routedTo: null,
    })
  })

  // What each sends, as of writing; iMessage sends Facebook's and X's together.
  const BOTS = [
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0",
    "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
    "Twitterbot/1.0",
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
    "WhatsApp/2.23.20.0",
    "TelegramBot (like TwitterBot)",
  ]
  const BROWSER =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"

  test("a link-preview bot with no shelf session gets the static card, not the redirect", () => {
    for (const ua of BOTS) {
      for (const path of ["/", "/anything"]) {
        expect(serve(path, "jackbox.martin.cam", undefined, { "user-agent": ua })).toEqual({
          path: "/jackbox/card",
          host: "jackbox.martin.cam",
          routedTo: "jackbox-card",
        })
      }
    }
  })

  test("a browser still goes to the hand-off, and a bot never gets more than the card", () => {
    expect(serve("/", "jackbox.martin.cam", undefined, { "user-agent": BROWSER })).toMatchObject({
      status: 303,
    })
    // A planted main-site cookie changes nothing; a real shelf session is the shelf, as before.
    expect(serve("/", "jackbox.martin.cam", SESSION, { "user-agent": BOTS[2] })).toMatchObject({
      path: "/jackbox/card",
    })
    expect(serve("/", "jackbox.martin.cam", SHELF, { "user-agent": BOTS[2] })).toMatchObject({
      path: "/jackbox",
    })
    const post = new NextRequest(`${ORIGIN}/`, {
      method: "POST",
      headers: { host: "jackbox.martin.cam", "user-agent": BOTS[2] },
    })
    expect(proxy(post).status).toBe(303)
  })

  test("the card is only for the jackbox host, and only while the feature is on", () => {
    expect(serve("/", "martin.cam", undefined, { "user-agent": BOTS[2] })).toEqual({
      path: "/",
      host: "martin.cam",
      routedTo: null,
    })
    expect(
      serve("/", "martin.cam", undefined, { [HOST_ROUTE_HEADER]: "jackbox-card" })
    ).toMatchObject({ path: "/", routedTo: null })
    Reflect.deleteProperty(process.env, "JACKBOX_SEAT_SECRET")
    expect(serve("/", "jackbox.martin.cam", undefined, { "user-agent": BOTS[2] })).toEqual({
      path: "/",
      host: "jackbox.martin.cam",
      routedTo: null,
    })
  })
})

describe("proxy: the old sign-in cookies", () => {
  // SITE_URL under bun test is the dev server's, so the site's host is localhost.
  const SITE = "http://localhost:3001"
  const exp = () => Math.floor(Date.now() / 1000) + 3600
  // The move ends on a fixed date (lib/session-move.ts tests both sides of it); here, the clock's.
  const moving = movingAllowed(Date.now())

  test("a page load with only an old cookie goes to the move route, or has it expired", () => {
    const res = proxy(request(`${SITE}/cnet?x=1`, `__Secure-cnet.session-token=${jwtLike(exp())}`))
    const set = res.headers.getSetCookie()
    // The proxy itself never sets the new cookie.
    expect(set.find((c) => c.startsWith("__Host-cnet.session-token="))).toBeUndefined()
    if (moving) {
      expect(res.status).toBe(307)
      const to = new URL(res.headers.get("location") ?? "")
      expect(to.pathname).toBe("/api/session-move")
      expect(to.searchParams.get("next")).toBe("/cnet?x=1")
      expect(set).toEqual([])
    } else {
      const gone = set.find((c) => c.startsWith("__Secure-cnet.session-token="))
      expect(gone?.toLowerCase()).toContain("domain=localhost")
    }
  })

  test("beside a __Host- cookie the old ones are only expired, the shared one on the domain", () => {
    const res = proxy(
      request(
        `${SITE}/cnet`,
        `__Host-cnet.session-token=new; __Secure-cnet.session-token=x; __Secure-authjs.session-token=y`
      )
    )
    expect(res.status).toBe(200)
    const set = res.headers.getSetCookie()
    const shared = set.find((c) => c.startsWith("__Secure-cnet.session-token=")) ?? ""
    expect(shared.toLowerCase()).toContain("domain=localhost")
    expect(shared).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/)
    const nextauth = set.find((c) => c.startsWith("__Secure-authjs.session-token=")) ?? ""
    expect(nextauth.toLowerCase()).not.toContain("domain=")
    expect(nextauth).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/)
  })

  test("a POST or an /api/ call is never redirected, and the route itself is not looped", () => {
    const cookie = `__Secure-cnet.session-token=${jwtLike(exp())}`
    for (const res of [
      proxy(
        new NextRequest(`${SITE}/cnet`, {
          method: "POST",
          headers: { host: "localhost:3001", cookie },
        })
      ),
      proxy(request(`${SITE}/api/session-move?next=/`, cookie)),
      proxy(request(`${SITE}/api/auth/session`, cookie)),
    ]) {
      expect(res.status).toBe(200)
    }
  })

  test("an old cookie does not steer the role guard; the new one does", () => {
    const storage = `h.${Buffer.from(JSON.stringify({ role: "storage" })).toString("base64url")}.s`
    const admin = `${SITE}/cnet/dashboard/admin`
    const old = proxy(
      request(admin, `__Host-cnet.session-token=; __Secure-cnet.session-token=${storage}`)
    )
    expect(old.status).toBe(200)
    expect(proxy(request(admin, `__Host-cnet.session-token=${storage}`)).status).toBe(307)
  })

  test("nothing is set on another host", () => {
    const res = proxy(
      request("https://invite.martin.cam/x", `__Secure-cnet.session-token=${jwtLike(exp())}`)
    )
    expect(res.headers.getSetCookie()).toEqual([])
  })
})
