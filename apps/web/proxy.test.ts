import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { NextRequest } from "next/server"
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

describe("proxy: moving the old sign-in cookie", () => {
  // SITE_URL under bun test is the dev server's, so the site's host is localhost.
  const SITE = "http://localhost:3001"

  test("the shared cookie is moved into the __Host- one and expired on the site's domain", () => {
    const exp = Math.floor(Date.now() / 1000) + 3600
    const res = proxy(request(`${SITE}/cnet`, `__Secure-cnet.session-token=${jwtLike(exp)}`))
    const set = res.headers.getSetCookie()
    const moved = set.find((c) => c.startsWith("__Host-cnet.session-token="))
    expect(moved).toContain(jwtLike(exp))
    expect(moved).toContain("Secure")
    expect(moved).toContain("HttpOnly")
    expect(moved).not.toContain("Domain")
    const gone = set.find((c) => c.startsWith("__Secure-cnet.session-token="))
    expect(gone?.toLowerCase()).toContain("domain=localhost")
    expect(gone).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/)
    // The page this request asked for already sees the new cookie.
    expect(res.headers.get("x-middleware-request-cookie")).toContain("__Host-cnet.session-token")
  })

  test("nothing is moved on another host", () => {
    const exp = Math.floor(Date.now() / 1000) + 3600
    const res = proxy(
      request("https://invite.martin.cam/x", `__Secure-cnet.session-token=${jwtLike(exp)}`)
    )
    expect(res.headers.getSetCookie()).toEqual([])
  })
})
