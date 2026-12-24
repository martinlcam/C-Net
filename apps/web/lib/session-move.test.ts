import { describe, expect, test } from "bun:test"
import { planSessionMove } from "./session-move"

const SITE = "https://martin.cam"
const NOW = 1_800_000_000
const prod = { NODE_ENV: "production" }
const jwtLike = (exp: number) => `h.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.s`

const SHARED = "__Secure-cnet.session-token"
const NEXTAUTH = "__Secure-authjs.session-token"
const HOST = "__Host-cnet.session-token"

describe("planSessionMove", () => {
  test("moves the shared cookie, with the life its token has left", () => {
    const token = jwtLike(NOW + 100)
    const plan = planSessionMove(`a=1; ${SHARED}=${token}`, "martin.cam", SITE, NOW, prod)
    expect(plan?.move).toEqual({ value: token, maxAge: 100 })
    expect(plan?.expire).toEqual([{ name: SHARED, domain: "martin.cam" }])
    expect(plan?.cookieHeader).toBe(`a=1; ${HOST}=${token}`)
  })

  test("moves next-auth's own cookie, expiring it host-only", () => {
    const token = jwtLike(NOW + 100)
    const plan = planSessionMove(`${NEXTAUTH}=${token}`, "martin.cam:443", SITE, NOW, prod)
    expect(plan?.move?.value).toBe(token)
    expect(plan?.expire).toEqual([{ name: NEXTAUTH }])
  })

  test("an existing __Host- cookie wins; the old ones are only expired", () => {
    const plan = planSessionMove(
      `${HOST}=new; ${SHARED}=${jwtLike(NOW + 100)}`,
      "martin.cam",
      SITE,
      NOW,
      prod
    )
    expect(plan?.move).toBeNull()
    expect(plan?.expire).toEqual([{ name: SHARED, domain: "martin.cam" }])
    expect(plan?.cookieHeader).toBe(`${HOST}=new`)
  })

  test("an expired, unreadable or doubled old cookie is not moved", () => {
    for (const cookie of [
      `${SHARED}=${jwtLike(NOW - 1)}`,
      `${SHARED}=garbage`,
      `${SHARED}=${jwtLike(NOW + 100)}; ${SHARED}=${jwtLike(NOW + 100)}`,
    ]) {
      const plan = planSessionMove(cookie, "martin.cam", SITE, NOW, prod)
      expect(plan?.move).toBeNull()
      expect(plan?.expire.length).toBe(1)
    }
  })

  test("nothing on another host, without old cookies, or in development", () => {
    const cookie = `${SHARED}=${jwtLike(NOW + 100)}`
    expect(planSessionMove(cookie, "jackbox.martin.cam", SITE, NOW, prod)).toBeNull()
    expect(planSessionMove(cookie, "stream.martin.cam", SITE, NOW, prod)).toBeNull()
    expect(planSessionMove("a=1", "martin.cam", SITE, NOW, prod)).toBeNull()
    expect(planSessionMove(cookie, "martin.cam", SITE, NOW, { NODE_ENV: "development" })).toBeNull()
  })
})
