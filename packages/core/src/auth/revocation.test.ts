import { describe, expect, test } from "bun:test"
import { isRevoked, RevocationCache, type Revocations } from "./revocation"

const list = (sids: string[], cutoffs: Record<string, number> = {}): Revocations => ({
  sids: new Set(sids),
  cutoffs: new Map(Object.entries(cutoffs)),
})

describe("isRevoked", () => {
  test("a token whose sid is revoked is refused, and only that one", () => {
    const r = list(["s1"])
    expect(isRevoked({ email: "a@x.test", sid: "s1", iat: 100 }, r)).toBe(true)
    expect(isRevoked({ email: "a@x.test", sid: "s2", iat: 100 }, r)).toBe(false)
  })

  test("a token from before the sid claim is not refused by a sid", () => {
    expect(isRevoked({ email: "a@x.test", iat: 100 }, list(["s1"]))).toBe(false)
  })

  test("a cutoff refuses the email's tokens issued at or before it, sid or not", () => {
    const r = list([], { "a@x.test": 200 })
    expect(isRevoked({ email: "a@x.test", iat: 150 }, r)).toBe(true)
    expect(isRevoked({ email: "a@x.test", sid: "s9", iat: 200 }, r)).toBe(true)
    expect(isRevoked({ email: "a@x.test", sid: "s9", iat: 201 }, r)).toBe(false)
    expect(isRevoked({ email: "b@x.test", iat: 150 }, r)).toBe(false)
  })

  test("the cutoff's email is matched without regard to case", () => {
    expect(isRevoked({ email: "A@X.test", iat: 1 }, list([], { "a@x.test": 5 }))).toBe(true)
  })

  test("a token with no iat cannot get past a cutoff", () => {
    expect(isRevoked({ email: "a@x.test" }, list([], { "a@x.test": 5 }))).toBe(true)
  })

  test("nothing revoked refuses nothing", () => {
    expect(isRevoked({ email: "a@x.test", sid: "s1", iat: 1 }, list([]))).toBe(false)
    expect(isRevoked({}, list(["s1"], { "a@x.test": 5 }))).toBe(false)
  })
})

describe("RevocationCache", () => {
  test("is null until the first load, then serves what was loaded", async () => {
    const cache = new RevocationCache(async () => list(["s1"]))
    expect(cache.current()).toBeNull()
    await cache.refresh()
    expect(cache.current()?.sids.has("s1")).toBe(true)
  })

  test("fresh() reloads only once the TTL has passed", async () => {
    let now = 0
    let loads = 0
    const cache = new RevocationCache(
      async () => {
        loads += 1
        return list([`s${loads}`])
      },
      1_000,
      () => now
    )
    await cache.fresh()
    await cache.fresh()
    expect(loads).toBe(1)
    now = 1_000
    const r = await cache.fresh()
    expect(loads).toBe(2)
    expect(r?.sids.has("s2")).toBe(true)
  })

  test("a failed load keeps the last good list", async () => {
    let fail = false
    const logged: string[] = []
    const cache = new RevocationCache(
      async () => {
        if (fail) throw new Error("db down")
        return list(["s1"])
      },
      0,
      Date.now,
      (m) => logged.push(m)
    )
    await cache.refresh()
    fail = true
    await cache.refresh()
    expect(cache.current()?.sids.has("s1")).toBe(true)
    expect(logged[0]).toContain("db down")
  })

  test("a load that never succeeded leaves it null", async () => {
    const cache = new RevocationCache(
      async () => {
        throw new Error("db down")
      },
      0,
      Date.now,
      () => {}
    )
    expect(await cache.fresh()).toBeNull()
  })

  test("concurrent refreshes share one load", async () => {
    let loads = 0
    const cache = new RevocationCache(async () => {
      loads += 1
      return list([])
    })
    await Promise.all([cache.refresh(), cache.refresh(), cache.refresh()])
    expect(loads).toBe(1)
  })
})
