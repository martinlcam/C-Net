import { describe, expect, it } from "bun:test"
import type { Revocations } from "@cnet/core/auth/revocation"
import { type SessionJwtDeps, sessionJwt } from "./session-revocation"

const list = (sids: string[], cutoffs: Record<string, number> = {}): Revocations => ({
  sids: new Set(sids),
  cutoffs: new Map(Object.entries(cutoffs)),
})

const signIn: Record<string, unknown> = { email: "a@x.test" }

function deps(revocations: Revocations | null, recordFails = false) {
  const recorded: [string, string][] = []
  const logged: string[] = []
  const d: SessionJwtDeps = {
    revocations: async () => revocations,
    record: async (sid, email) => {
      if (recordFails) throw new Error("db down")
      recorded.push([sid, email])
    },
    newSid: () => "sid-new",
    log: (m) => logged.push(m),
  }
  return { d, recorded, logged }
}

describe("sessionJwt", () => {
  it("stamps a session id at sign-in and records it", async () => {
    const { d, recorded } = deps(list([]))
    const token = await sessionJwt(signIn, { email: "a@x.test" }, d)
    expect(token?.sid).toBe("sid-new")
    expect(recorded).toEqual([["sid-new", "a@x.test"]])
  })

  it("still signs in when the session id cannot be recorded", async () => {
    const { d, logged } = deps(list([]), true)
    const token = await sessionJwt(signIn, { email: "a@x.test" }, d)
    expect(token?.sid).toBe("sid-new")
    expect(logged[0]).toContain("db down")
  })

  it("ends a session whose sid was revoked", async () => {
    const { d } = deps(list(["s1"]))
    expect(await sessionJwt({ email: "a@x.test", sid: "s1", iat: 10 }, undefined, d)).toBeNull()
  })

  it("keeps a session from before session ids until its email is signed out everywhere", async () => {
    const old = { email: "a@x.test", iat: 10 }
    expect(await sessionJwt(old, undefined, deps(list(["s1"])).d)).toEqual(old)
    expect(await sessionJwt(old, undefined, deps(list([], { "a@x.test": 10 })).d)).toBeNull()
  })

  it("keeps a session signed in after the cutoff", async () => {
    const fresh = { email: "a@x.test", sid: "s2", iat: 11 }
    expect(await sessionJwt(fresh, undefined, deps(list([], { "a@x.test": 10 })).d)).toEqual(fresh)
  })

  it("lets the session through, and logs, when revocations never loaded", async () => {
    const { d, logged } = deps(null)
    const token = { email: "a@x.test", sid: "s1", iat: 10 }
    expect(await sessionJwt(token, undefined, d)).toEqual(token)
    expect(logged).toHaveLength(1)
  })
})
