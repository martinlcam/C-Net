import "@cnet/core/env"
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import type { Server } from "node:http"
import { db, recordAuthSession } from "@cnet/db"
import { authSessionCutoffs, authSessions } from "@cnet/db/schema"
import { inArray } from "drizzle-orm"
import jwt from "jsonwebtoken"
import { startRevocations, stopRevocations } from "../src/lib/revocations"
import { verifySession } from "../src/middleware/auth.middleware"
import { createApp } from "../src/server"

/*
 * Session revocation end to end against the local database (bun run db:migrate first, like the
 * BDD suite): the superuser routes, the API refusing a revoked token, and verifySession, which
 * the Jackbox stream authz also uses.
 */

const AUTH = "sessions-test-auth-secret"
const MARTIN = "martin@rev.test"
const ALICE = "alice@rev.test"
const BOB = "bob@rev.test"
const EMAILS = [MARTIN, ALICE, BOB]

const ENV: Record<string, string> = {
  NODE_ENV: "production",
  ALLOWED_PAGE_ORIGINS: "",
  AUTH_SECRET: AUTH,
  VAULT_ALLOWLIST: JSON.stringify([
    { email: MARTIN, role: "super" },
    { email: ALICE, role: "storage" },
    { email: BOB, role: "storage" },
  ]),
}
const saved: Record<string, string | undefined> = {}

/** A session token as the web signs it; `sid` absent is one from before session ids. */
function token(email: string, opts: { sid?: string; iat?: number } = {}) {
  const iat = opts.iat ?? Math.floor(Date.now() / 1000)
  const claims: Record<string, unknown> = { id: crypto.randomUUID(), email, name: email, iat }
  if (opts.sid) claims.sid = opts.sid
  return jwt.sign(claims, AUTH, { expiresIn: 600 })
}

let server: Server
let base = ""

async function call(method: string, path: string, bearer?: string, body?: unknown) {
  const r = await fetch(`${base}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "Sec-Fetch-Site": "same-origin",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  })
  const text = await r.text()
  return { status: r.status, body: text ? JSON.parse(text) : null }
}

async function clean() {
  await db.delete(authSessions).where(inArray(authSessions.email, EMAILS))
  await db.delete(authSessionCutoffs).where(inArray(authSessionCutoffs.email, EMAILS))
}

describe("session revocation", () => {
  let martinSid = ""
  let martin = ""

  beforeAll(async () => {
    for (const [k, v] of Object.entries(ENV)) {
      saved[k] = process.env[k]
      process.env[k] = v
    }
    await clean()
    await startRevocations()
    martinSid = crypto.randomUUID()
    await recordAuthSession(db, martinSid, MARTIN)
    martin = token(MARTIN, { sid: martinSid })
    const app = createApp()
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve())
    })
    const addr = server.address()
    if (!addr || typeof addr === "string") throw new Error("no port")
    base = `http://127.0.0.1:${addr.port}`
  })

  afterAll(async () => {
    server?.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    stopRevocations()
    await clean()
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  })

  test("only the superuser may list or revoke", async () => {
    const alice = token(ALICE, { sid: crypto.randomUUID() })
    expect((await call("GET", "/auth/sessions", alice)).status).toBe(403)
    expect((await call("POST", "/auth/sessions/revoke", alice, { sid: martinSid })).status).toBe(
      403
    )
    expect((await call("POST", "/auth/sessions/revoke-all", alice, { email: MARTIN })).status).toBe(
      403
    )
    expect((await call("GET", "/auth/sessions", undefined)).status).toBe(401)
  })

  test("the list shows recorded sessions and which one is the caller's", async () => {
    const r = await call("GET", `/auth/sessions?email=${encodeURIComponent(MARTIN)}`, martin)
    expect(r.status).toBe(200)
    expect(r.body.sessions).toEqual([
      expect.objectContaining({ sid: martinSid, email: MARTIN, revokedAt: null, current: true }),
    ])
  })

  test("revoking one session ends it and leaves the others", async () => {
    const one = crypto.randomUUID()
    const two = crypto.randomUUID()
    await recordAuthSession(db, one, ALICE)
    await recordAuthSession(db, two, ALICE)
    const first = token(ALICE, { sid: one })
    const second = token(ALICE, { sid: two })
    expect((await call("GET", "/vault/me", first)).status).toBe(200)

    expect((await call("POST", "/auth/sessions/revoke", martin, { sid: one })).status).toBe(200)
    expect((await call("GET", "/vault/me", first)).status).toBe(401)
    expect((await call("GET", "/vault/me", second)).status).toBe(200)
    // The stream authz verifies the cookie with the same function, and answers 403 on a throw.
    expect(() => verifySession(first)).toThrow("Revoked")
    expect(verifySession(second).email).toBe(ALICE)

    expect((await call("POST", "/auth/sessions/revoke", martin, { sid: one })).status).toBe(404)
    expect((await call("POST", "/auth/sessions/revoke", martin, { sid: "" })).status).toBe(400)
  })

  test("a token from before session ids keeps working until its email is signed out", async () => {
    const before = Math.floor(Date.now() / 1000) - 60
    const legacy = token(BOB, { iat: before })
    const recorded = crypto.randomUUID()
    await recordAuthSession(db, recorded, BOB)
    const withSid = token(BOB, { sid: recorded, iat: before })
    expect((await call("GET", "/vault/me", legacy)).status).toBe(200)

    const r = await call("POST", "/auth/sessions/revoke-all", martin, { email: "Bob@Rev.test" })
    expect(r.status).toBe(200)
    expect(r.body.revoked).toBe(1)
    expect((await call("GET", "/vault/me", legacy)).status).toBe(401)
    expect((await call("GET", "/vault/me", withSid)).status).toBe(401)

    // Signing in again afterwards gives a token issued after the cutoff, which works.
    const later = token(BOB, { sid: crypto.randomUUID(), iat: before + 3600 })
    expect((await call("GET", "/vault/me", later)).status).toBe(200)

    const list = await call("GET", "/auth/sessions", martin)
    expect(list.body.signedOutEverywhere).toContainEqual(expect.objectContaining({ email: BOB }))
    expect((await call("POST", "/auth/sessions/revoke-all", martin, { email: "x" })).status).toBe(
      400
    )
  })

  test("a token for a session nobody revoked is untouched", async () => {
    expect((await call("GET", "/vault/me", martin)).status).toBe(200)
    expect((await call("GET", "/vault/me", token(MARTIN))).status).toBe(200)
  })

  test("before the revocations have loaded once, the API refuses rather than guess", async () => {
    await startRevocations(async () => {
      throw new Error("db down")
    })
    expect(() => verifySession(martin)).toThrow("Session check unavailable")
    expect((await call("GET", "/vault/me", martin)).status).toBe(503)
  })
})
