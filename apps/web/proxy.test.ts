import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { NextRequest } from "next/server"
import proxy from "./proxy"

const KEYS = ["JACKBOX_CMD_SECRET", "AUTH_COOKIE_DOMAIN", "JACKBOX_URL"] as const
const saved: Record<string, string | undefined> = {}

function request(url: string, cookie?: string) {
  const u = new URL(url)
  return new NextRequest(url, {
    headers: { host: u.host, ...(cookie ? { cookie } : {}) },
  })
}

const SESSION = "__Secure-cnet.session-token=x.e30.y"
const rewrittenTo = (res: Response) => res.headers.get("x-middleware-rewrite")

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
    const res = proxy(request("https://jackbox.martin.cam/"))
    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toEndWith("/auth/signin?callbackUrl=/jackbox/go")
  })

  test("the old authjs cookie does not count as signed in", () => {
    const res = proxy(request("https://jackbox.martin.cam/", "__Secure-authjs.session-token=x"))
    expect(res.status).toBe(303)
  })

  test("a signed-in visitor gets the shelf, whatever the path", () => {
    for (const path of ["/", "/anything", "/jackbox/go"]) {
      const res = proxy(request(`https://jackbox.martin.cam${path}`, SESSION))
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

  test("off until configured: the jackbox host is not routed", () => {
    Reflect.deleteProperty(process.env, "JACKBOX_CMD_SECRET")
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
