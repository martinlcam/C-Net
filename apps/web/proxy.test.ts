import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { NextRequest } from "next/server"
import { movingAllowed } from "./lib/session-move"
import proxy from "./proxy"

const KEYS = ["JACKBOX_CMD_SECRET", "JACKBOX_SEAT_SECRET", "JACKBOX_URL"] as const
const saved: Record<string, string | undefined> = {}

function request(url: string, cookie?: string) {
  const u = new URL(url)
  return new NextRequest(url, {
    headers: { host: u.host, ...(cookie ? { cookie } : {}) },
  })
}

const SHELF = "__Host-jbx-shelf=x.y"
const rewrittenTo = (res: Response) => res.headers.get("x-middleware-rewrite")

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
    const res = proxy(request("https://jackbox.martin.cam/"))
    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toEndWith("/jackbox/go")
  })

  test("a main-site sign-in cookie, old or new, does not count on the shelf host", () => {
    for (const cookie of [
      "__Host-cnet.session-token=x",
      "__Secure-cnet.session-token=x",
      "__Secure-authjs.session-token=x",
    ]) {
      expect(proxy(request("https://jackbox.martin.cam/", cookie)).status).toBe(303)
    }
  })

  test("a visitor with a shelf session gets the shelf, whatever the path", () => {
    for (const path of ["/", "/anything", "/jackbox/go"]) {
      const res = proxy(request(`https://jackbox.martin.cam${path}`, SHELF))
      expect(new URL(rewrittenTo(res) ?? "").pathname).toBe("/jackbox")
    }
  })

  test("next-auth, Next's assets, crawler files and static files pass through", () => {
    for (const path of [
      "/api/auth/session",
      "/_next/webpack-hmr",
      "/robots.txt",
      "/fonts/a.woff2",
    ]) {
      const res = proxy(request(`https://jackbox.martin.cam${path}`))
      expect(res.status).toBe(200)
      expect(rewrittenTo(res)).toBeNull()
    }
  })

  test("off until both secrets are set: the jackbox host is not routed", () => {
    Reflect.deleteProperty(process.env, "JACKBOX_SEAT_SECRET")
    const res = proxy(request("https://jackbox.martin.cam/"))
    expect(res.status).toBe(200)
    expect(rewrittenTo(res)).toBeNull()
  })

  test("martin.cam and invite are unchanged", () => {
    expect(rewrittenTo(proxy(request("https://martin.cam/")))).toBeNull()
    expect(
      new URL(rewrittenTo(proxy(request("https://invite.martin.cam/abc"))) ?? "").pathname
    ).toBe("/invite/abc")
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
