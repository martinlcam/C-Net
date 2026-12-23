import { describe, expect, test } from "bun:test"
import {
  cookieValues,
  LEGACY_SESSION_COOKIES,
  readSessionCookie,
  SHARED_SESSION_COOKIE,
  sessionCookieDomain,
  sessionCookieNames,
} from "./session-cookie"

const shared = { AUTH_COOKIE_DOMAIN: ".martin.cam" }

describe("session cookie", () => {
  test("no AUTH_COOKIE_DOMAIN keeps the legacy names", () => {
    expect(sessionCookieDomain({})).toBeUndefined()
    expect(sessionCookieDomain({ AUTH_COOKIE_DOMAIN: "  " })).toBeUndefined()
    expect(sessionCookieNames({})).toEqual(LEGACY_SESSION_COOKIES)
  })

  test("AUTH_COOKIE_DOMAIN reads only the shared name", () => {
    expect(sessionCookieDomain(shared)).toBe(".martin.cam")
    expect(sessionCookieNames(shared)).toEqual([SHARED_SESSION_COOKIE])
  })

  test("cookieValues finds every value of a name, decoded", () => {
    expect(cookieValues("a=1; b=2; a=%33", "a")).toEqual(["1", "3"])
    expect(cookieValues('a="x"', "a")).toEqual(["x"])
    expect(cookieValues("ab=1; junk", "a")).toEqual([])
    expect(cookieValues(undefined, "a")).toEqual([])
  })

  test("legacy mode reads the first legacy cookie and tolerates repeats", () => {
    expect(readSessionCookie("authjs.session-token=t1", {})).toEqual({ kind: "one", value: "t1" })
    expect(readSessionCookie("authjs.session-token=t1; authjs.session-token=t2", {})).toEqual({
      kind: "one",
      value: "t1",
    })
    expect(readSessionCookie(`${SHARED_SESSION_COOKIE}=t`, {})).toEqual({ kind: "none" })
  })

  test("shared mode ignores the old host-only cookie", () => {
    expect(readSessionCookie("__Secure-authjs.session-token=old", shared)).toEqual({ kind: "none" })
    expect(
      readSessionCookie(`__Secure-authjs.session-token=old; ${SHARED_SESSION_COOKIE}=new`, shared)
    ).toEqual({ kind: "one", value: "new" })
  })

  test("shared mode refuses the name sent twice", () => {
    expect(
      readSessionCookie(`${SHARED_SESSION_COOKIE}=planted; ${SHARED_SESSION_COOKIE}=real`, shared)
    ).toEqual({ kind: "duplicate", name: SHARED_SESSION_COOKIE })
  })

  test("an empty value counts as absent", () => {
    expect(readSessionCookie(`${SHARED_SESSION_COOKIE}=`, shared)).toEqual({ kind: "none" })
  })
})
