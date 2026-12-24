import { describe, expect, test } from "bun:test"
import type { Revocations } from "@cnet/core/auth/revocation"
import jwt from "jsonwebtoken"
import { type MoveDeps, movableToken } from "./session-move-check"

const SECRET = "auth-secret-for-tests"
const NOW = 1_800_000_000_000
const nowS = NOW / 1000
const SHARED = "__Secure-cnet.session-token"
const NEXTAUTH = "__Secure-authjs.session-token"

const sign = (claims: Record<string, unknown>, secret = SECRET) =>
  jwt.sign({ email: "a@x.test", sid: "sid-1", iat: nowS - 60, exp: nowS + 3600, ...claims }, secret)

const none: Revocations = { sids: new Set(), cutoffs: new Map() }

const deps = (over: Partial<MoveDeps> = {}): MoveDeps => ({
  secret: SECRET,
  isAllowed: (email) => email === "a@x.test",
  revocations: async () => none,
  ...over,
})

describe("movableToken", () => {
  test("a token that verifies, is allowlisted and not revoked moves, with the life it has left", async () => {
    const token = sign({})
    expect(await movableToken(`${SHARED}=${token}`, NOW, deps())).toEqual({
      value: token,
      maxAge: 3600,
    })
    expect((await movableToken(`${NEXTAUTH}=${token}`, NOW, deps()))?.value).toBe(token)
  })

  test("a forged, expired, unsigned or other-algorithm token does not", async () => {
    for (const token of [
      sign({}, "another-secret"),
      sign({ exp: nowS - 1 }),
      `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(
        JSON.stringify({ email: "a@x.test", exp: nowS + 3600 })
      ).toString("base64url")}.`,
      jwt.sign({ email: "a@x.test", exp: nowS + 3600 }, SECRET, { algorithm: "HS512" }),
      "garbage",
    ]) {
      expect(await movableToken(`${SHARED}=${token}`, NOW, deps())).toBeNull()
    }
  })

  test("one off the allowlist, or revoked by sid or by cutoff, does not", async () => {
    expect(await movableToken(`${SHARED}=${sign({ email: "eve@x.test" })}`, NOW, deps())).toBeNull()
    const bySid: Revocations = { sids: new Set(["sid-1"]), cutoffs: new Map() }
    expect(
      await movableToken(`${SHARED}=${sign({})}`, NOW, deps({ revocations: async () => bySid }))
    ).toBeNull()
    const byCutoff: Revocations = { sids: new Set(), cutoffs: new Map([["a@x.test", nowS]]) }
    expect(
      await movableToken(`${SHARED}=${sign({})}`, NOW, deps({ revocations: async () => byCutoff }))
    ).toBeNull()
  })

  test("nothing moves when the revocations cannot be read, or with no secret", async () => {
    const cookie = `${SHARED}=${sign({})}`
    expect(await movableToken(cookie, NOW, deps({ revocations: async () => null }))).toBeNull()
    expect(await movableToken(cookie, NOW, deps({ secret: undefined }))).toBeNull()
  })

  test("a name sent twice is not moved; the other old name may be", async () => {
    const good = sign({})
    expect(await movableToken(`${SHARED}=${good}; ${SHARED}=${good}`, NOW, deps())).toBeNull()
    expect(
      (await movableToken(`${SHARED}=x; ${SHARED}=y; ${NEXTAUTH}=${good}`, NOW, deps()))?.value
    ).toBe(good)
  })
})
