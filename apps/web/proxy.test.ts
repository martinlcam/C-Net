import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match"
import { matchHas } from "next/dist/shared/lib/router/utils/prepare-destination"
import { getRelativeURL } from "next/dist/shared/lib/router/utils/relativize-url"
import { NextRequest } from "next/server"
import proxy, { config, HOST_ROUTE_HEADER } from "./proxy"

const KEYS = ["JACKBOX_CMD_SECRET", "AUTH_COOKIE_DOMAIN", "JACKBOX_URL"] as const
const saved: Record<string, string | undefined> = {}

// Where `next start -H 127.0.0.1 -p 3001` sees itself. Next hands the proxy a request whose URL
// names that origin but whose `nextUrl` says localhost instead (next/dist/server/web/next-url.js).
const ORIGIN = "http://127.0.0.1:3001"

const SESSION = "__Secure-cnet.session-token=x.e30.y"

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

describe("proxy: the jackbox host", () => {
  beforeEach(() => {
    for (const k of KEYS) saved[k] = process.env[k]
    process.env.JACKBOX_CMD_SECRET = "secret"
    process.env.AUTH_COOKIE_DOMAIN = ".martin.cam"
    Reflect.deleteProperty(process.env, "JACKBOX_URL")
  })

  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) Reflect.deleteProperty(process.env, k)
      else process.env[k] = saved[k]
    }
  })

  test("a visitor with no session cookie goes to sign-in with a 303", () => {
    const res = serve("/", "jackbox.martin.cam")
    expect(res).toMatchObject({ status: 303 })
    expect((res as { redirect: string }).redirect).toEndWith("/auth/signin?callbackUrl=/jackbox/go")
  })

  test("the old authjs cookie does not count as signed in", () => {
    expect(serve("/", "jackbox.martin.cam", "__Secure-authjs.session-token=x")).toMatchObject({
      status: 303,
    })
  })

  // The loop of PR #51: the shelf was proxied out to localhost:3001 and saw that as its host.
  test("a signed-in visitor gets the shelf on the jackbox host, under next start -H 127.0.0.1", () => {
    for (const path of ["/", "/anything", "/jackbox/go", "/jackbox"]) {
      expect(serve(path, "jackbox.martin.cam", SESSION)).toEqual({
        path: "/jackbox",
        host: "jackbox.martin.cam",
        routedTo: "jackbox",
      })
    }
  })

  test("the proxy never rewrites to a URL Next would proxy out", () => {
    for (const host of ["jackbox.martin.cam", "invite.martin.cam", "martin.cam"]) {
      expect(
        proxy(new NextRequest(`${ORIGIN}/abc`, { headers: { host, cookie: SESSION } })).headers.get(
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

  test("off until configured: the jackbox host is not routed", () => {
    Reflect.deleteProperty(process.env, "JACKBOX_CMD_SECRET")
    expect(serve("/", "jackbox.martin.cam", SESSION)).toEqual({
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
})
