import { describe, expect, test } from "bun:test"
import {
  hasHostSession,
  movingAllowed,
  oldSessionCookies,
  SESSION_MOVE_ENDS_MS,
  safeNext,
  wantsMove,
} from "./session-move"

const SITE = "https://martin.cam"
const prod = { NODE_ENV: "production" }
const BEFORE = SESSION_MOVE_ENDS_MS - 1
const AFTER = SESSION_MOVE_ENDS_MS

const SHARED = "__Secure-cnet.session-token"
const NEXTAUTH = "__Secure-authjs.session-token"
const HOST = "__Host-cnet.session-token"

describe("the end date", () => {
  test("is 2027-01-31 00:00 UTC", () => {
    expect(new Date(SESSION_MOVE_ENDS_MS).toISOString()).toBe("2027-01-31T00:00:00.000Z")
  })

  test("before it a move is wanted; from it on, never, and the old cookies are only expired", () => {
    expect(movingAllowed(BEFORE)).toBe(true)
    expect(movingAllowed(AFTER)).toBe(false)
    const cookie = `${SHARED}=t`
    expect(wantsMove(cookie, "martin.cam", SITE, BEFORE, prod)).toBe(true)
    expect(wantsMove(cookie, "martin.cam", SITE, AFTER, prod)).toBe(false)
    expect(wantsMove(cookie, "martin.cam", SITE, AFTER + 365 * 86_400_000, prod)).toBe(false)
    expect(oldSessionCookies(cookie, "martin.cam", SITE, prod)).toEqual([
      { name: SHARED, domain: "martin.cam" },
    ])
  })
})

describe("wantsMove", () => {
  test("never with a __Host- session cookie, whole, chunked or empty", () => {
    for (const host of [`${HOST}=new`, `${HOST}.0=a`, `${HOST}=`]) {
      expect(hasHostSession(`${host}; ${SHARED}=t`)).toBe(true)
      expect(wantsMove(`${host}; ${SHARED}=t`, "martin.cam", SITE, BEFORE, prod)).toBe(false)
    }
  })

  test("only for exactly one value of an old name", () => {
    expect(wantsMove(`${NEXTAUTH}=t`, "martin.cam:443", SITE, BEFORE, prod)).toBe(true)
    expect(wantsMove(`${SHARED}=a; ${SHARED}=b`, "martin.cam", SITE, BEFORE, prod)).toBe(false)
    expect(wantsMove("a=1", "martin.cam", SITE, BEFORE, prod)).toBe(false)
  })

  test("only on the site's own host, outside development", () => {
    const cookie = `${SHARED}=t`
    expect(wantsMove(cookie, "jackbox.martin.cam", SITE, BEFORE, prod)).toBe(false)
    expect(wantsMove(cookie, "stream.martin.cam", SITE, BEFORE, prod)).toBe(false)
    expect(wantsMove(cookie, "martin.cam", SITE, BEFORE, { NODE_ENV: "development" })).toBe(false)
  })
})

describe("oldSessionCookies", () => {
  test("the shared cookie on the site's domain, next-auth's host-only, with chunks", () => {
    expect(
      oldSessionCookies(
        `${HOST}=n; ${SHARED}=x; ${NEXTAUTH}.0=a; ${NEXTAUTH}.1=b`,
        "martin.cam",
        SITE,
        prod
      )
    ).toEqual([
      { name: SHARED, domain: "martin.cam" },
      { name: `${NEXTAUTH}.0` },
      { name: `${NEXTAUTH}.1` },
    ])
  })

  test("a name that only starts like an old one is not touched", () => {
    expect(oldSessionCookies(`${SHARED}x=1; ${SHARED}.a=2`, "martin.cam", SITE, prod)).toEqual([])
  })

  test("nothing on another host or in development", () => {
    const cookie = `${SHARED}=t`
    expect(oldSessionCookies(cookie, "jackbox.martin.cam", SITE, prod)).toEqual([])
    expect(oldSessionCookies(cookie, "martin.cam", SITE, { NODE_ENV: "development" })).toEqual([])
  })
})

describe("safeNext", () => {
  test("a local path is kept; anything else goes home", () => {
    expect(safeNext("/cnet/dashboard?x=1")).toBe("/cnet/dashboard?x=1")
    for (const bad of [null, "", "https://evil.test/", "//evil.test", "/\\evil.test", "x"]) {
      expect(safeNext(bad)).toBe("/")
    }
  })
})
