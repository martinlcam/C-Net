import { describe, expect, test } from "bun:test"
import {
  cookieValues,
  HOST_SESSION_COOKIE,
  hostSessionCookie,
  LEGACY_SESSION_COOKIES,
  NEXTAUTH_SECURE_SESSION_COOKIE,
  readSessionCookie,
  SHARED_SESSION_COOKIE,
  sessionCookieNames,
} from "./session-cookie"

const dev = { NODE_ENV: "development" }
const prod = { NODE_ENV: "production" }

describe("session cookie", () => {
  test("outside development only the __Host- name is read", () => {
    expect(hostSessionCookie(prod)).toBe(true)
    // A missing or misspelt NODE_ENV gets the strict cookie, not the loose dev names.
    expect(hostSessionCookie({})).toBe(true)
    expect(hostSessionCookie({ NODE_ENV: "dev" })).toBe(true)
    expect(sessionCookieNames(prod)).toEqual([HOST_SESSION_COOKIE])
  })

  test("development keeps next-auth's names", () => {
    expect(hostSessionCookie(dev)).toBe(false)
    expect(sessionCookieNames(dev)).toEqual(LEGACY_SESSION_COOKIES)
  })

  test("cookieValues finds every value of a name, decoded", () => {
    expect(cookieValues("a=1; b=2; a=%33", "a")).toEqual(["1", "3"])
    expect(cookieValues('a="x"', "a")).toEqual(["x"])
    expect(cookieValues("ab=1; junk", "a")).toEqual([])
    expect(cookieValues(undefined, "a")).toEqual([])
  })

  test("development reads the first legacy cookie and tolerates repeats", () => {
    expect(readSessionCookie("authjs.session-token=t1", dev)).toEqual({ kind: "one", value: "t1" })
    expect(readSessionCookie("authjs.session-token=t1; authjs.session-token=t2", dev)).toEqual({
      kind: "one",
      value: "t1",
    })
    expect(readSessionCookie(`${HOST_SESSION_COOKIE}=t`, dev)).toEqual({ kind: "none" })
  })

  test("the old shared and next-auth cookies are never read as a session", () => {
    expect(readSessionCookie(`${SHARED_SESSION_COOKIE}=old`, prod)).toEqual({ kind: "none" })
    expect(readSessionCookie(`${NEXTAUTH_SECURE_SESSION_COOKIE}=old`, prod)).toEqual({
      kind: "none",
    })
    expect(
      readSessionCookie(`${SHARED_SESSION_COOKIE}=old; ${HOST_SESSION_COOKIE}=new`, prod)
    ).toEqual({ kind: "one", value: "new" })
  })

  test("the __Host- name sent twice is refused", () => {
    expect(
      readSessionCookie(`${HOST_SESSION_COOKIE}=planted; ${HOST_SESSION_COOKIE}=real`, prod)
    ).toEqual({ kind: "duplicate", name: HOST_SESSION_COOKIE })
  })

  test("an empty value counts as absent", () => {
    expect(readSessionCookie(`${HOST_SESSION_COOKIE}=`, prod)).toEqual({ kind: "none" })
  })
})
