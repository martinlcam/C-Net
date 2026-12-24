import "@cnet/core/env"
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import type { Server } from "node:http"
import { SHARED_SESSION_COOKIE } from "@cnet/core/access/session-cookie"
import {
  buildReply,
  JACKBOX_KEY_PREFIXES,
  JACKBOX_KEYS,
  JACKBOX_REPLY_CHANNEL,
} from "@cnet/core/jackbox/protocol"
import { Redis } from "ioredis"
import jwt from "jsonwebtoken"
import { getJackbox, resetJackbox, startJackbox } from "../../src/jackbox/runtime"
import { closeRedis } from "../../src/lib/redis-client"
import { createApp } from "../../src/server"
import { FakeAgent } from "./fake-agent"
import { type FakeEdge, startFakeEdge } from "./fake-edge"

/*
 * The Jackbox API end to end against a real Redis: the Express routes, the reply subscriber,
 * the authz listener, a fake launch agent on the command channel, and a fake edge that asks
 * authz the way the edge VM's Caddy does.
 */

const REDIS_URL = process.env.REDIS_URL
const SECRET = "jackbox-test-secret-0123456789abcdef"
const AUTH = "jackbox-test-auth-secret"

const ENV: Record<string, string> = {
  NODE_ENV: "production",
  ALLOWED_PAGE_ORIGINS: "",
  AUTH_SECRET: AUTH,
  AUTH_COOKIE_DOMAIN: ".martin.test",
  JACKBOX_CMD_SECRET: SECRET,
  JACKBOX_AUTHZ_PORT: "0",
  JACKBOX_PACKS: "pp1,pp3,quiplash3",
  VAULT_ALLOWLIST: JSON.stringify([
    { email: "martin@x.test", role: "super" },
    { email: "alice@x.test", role: "storage" },
    { email: "bob@x.test", role: "storage" },
    { email: "carol@x.test", role: "storage" },
    { email: "dave@x.test", role: "storage" },
  ]),
}
const saved: Record<string, string | undefined> = {}

const token = (email: string, name: string) =>
  jwt.sign({ id: email, sub: email, email, name }, AUTH, { expiresIn: 600 })
const cookieOf = (email: string, name = email.split("@")[0]) =>
  `${SHARED_SESSION_COOKIE}=${token(email, name)}`
const ALICE = () => cookieOf("alice@x.test", "Alice")
const BOB = () => cookieOf("bob@x.test", "Bob")
const CAROL = () => cookieOf("carol@x.test", "Carol")
const MARTIN = () => cookieOf("martin@x.test", "Martin")
const DAVE = () => cookieOf("dave@x.test", "Dave")

let server: Server
let base = ""
let authzUrl = ""
let jackbox: ReturnType<typeof startJackbox>
let agent: FakeAgent
let edge: FakeEdge
let redis: Redis

async function api(method: string, path: string, cookie?: string, body?: unknown) {
  const r = await fetch(`${base}/jackbox${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "Sec-Fetch-Site": "same-origin",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  })
  const text = await r.text()
  return { status: r.status, body: text ? JSON.parse(text) : null }
}

async function authz(cookie?: string) {
  const r = await fetch(authzUrl, { headers: cookie ? { Cookie: cookie } : {} })
  return {
    status: r.status,
    role: r.headers.get("x-jbx-role"),
    location: r.headers.get("location"),
    setCookie: r.headers.get("set-cookie"),
    body: await r.text(),
  }
}

async function until<T>(read: () => Promise<T>, ok: (v: T) => boolean, ms = 4000): Promise<T> {
  const end = Date.now() + ms
  let last = await read()
  while (!ok(last)) {
    if (Date.now() > end) throw new Error(`timed out; last: ${JSON.stringify(last)}`)
    await Bun.sleep(25)
    last = await read()
  }
  return last
}

/** Every Jackbox key, the per-user and per-reply ones included. */
async function clearKeys() {
  const extra: string[] = []
  for (const prefix of Object.values(JACKBOX_KEY_PREFIXES))
    extra.push(...(await redis.keys(`${prefix}*`)))
  await redis.del(...Object.values(JACKBOX_KEYS), ...extra)
}

const rechecks = () => agent.received.filter((c) => c.cmd === "recheck").length

/** Age the recheck-due mark past the settle time, as if the seat went 20 s ago. */
const settle = async () => {
  if (await redis.exists(JACKBOX_KEYS.recheckDue))
    await redis.set(JACKBOX_KEYS.recheckDue, String(Date.now() - 20_000), "KEEPTTL")
}

const stateOf = async (cookie: string) => (await api("GET", "/status", cookie)).body.state

describe.skipIf(!REDIS_URL)("jackbox API", () => {
  beforeAll(async () => {
    for (const [k, v] of Object.entries(ENV)) {
      saved[k] = process.env[k]
      process.env[k] = v
    }
    redis = new Redis(REDIS_URL as string)
    await clearKeys()
    resetJackbox()
    const app = createApp()
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve())
    })
    const addr = server.address()
    if (!addr || typeof addr === "string") throw new Error("no port")
    base = `http://127.0.0.1:${addr.port}`
    jackbox = startJackbox()
    if (!jackbox) throw new Error("jackbox did not start")
    const authzServer = jackbox.authz
    await until(
      async () => authzServer.address(),
      (a) => !!a
    )
    const a = authzServer.address()
    if (!a || typeof a === "string") throw new Error("no authz port")
    authzUrl = `http://127.0.0.1:${a.port}/jackbox/authz`
    edge = startFakeEdge(authzUrl)
    agent = new FakeAgent({
      redisUrl: REDIS_URL as string,
      secret: SECRET,
      heartbeatMs: 100,
      stepMs: 150,
    })
  })

  afterAll(async () => {
    edge?.stop()
    await agent?.close()
    await jackbox?.close()
    server?.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await clearKeys()
    await redis.quit()
    resetJackbox()
    await closeRedis()
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) Reflect.deleteProperty(process.env, k)
      else process.env[k] = v
    }
  })

  test("needs a session, and refuses the session cookie sent twice", async () => {
    expect((await api("GET", "/status")).status).toBe(401)
    expect((await api("GET", "/status", `${ALICE()}; ${BOB()}`)).status).toBe(401)
    expect((await api("GET", "/status", ALICE())).status).toBe(200)
  })

  test("the old host-only cookie no longer signs anyone in", async () => {
    const old = `__Secure-authjs.session-token=${token("alice@x.test", "Alice")}`
    expect((await api("GET", "/status", old)).status).toBe(401)
  })

  test("with no agent heartbeat the machine is offline and cannot start", async () => {
    const s = await api("GET", "/status", ALICE())
    expect(s.body.state).toBe("offline")
    expect(s.body.canStart).toBe(false)
    expect((await api("POST", "/start", ALICE(), { pack: "pp3" })).status).toBe(409)
  })

  test("a forged heartbeat is ignored", async () => {
    const forged = buildReply("not-the-secret", {
      id: "forged-1",
      ts: Date.now(),
      sid: null,
      state: "idle",
      pack: null,
      pages: 0,
      err: null,
    })
    await redis.publish(JACKBOX_REPLY_CHANNEL, JSON.stringify(forged))
    await Bun.sleep(150)
    expect(await stateOf(ALICE())).toBe("offline")
  })

  test("once the agent reports, the shelf is idle with the installed packs", async () => {
    await agent.start()
    const s = await until(
      () => api("GET", "/status", ALICE()),
      (r) => r.body.state === "idle"
    )
    expect(s.body).toMatchObject({
      state: "idle",
      pack: null,
      owner: null,
      canStart: true,
      canStop: false,
      canModerate: false,
      seated: false,
      cap: 6,
      packs: ["pp1", "pp3", "quiplash3"],
    })
    expect(s.body.seatHolders).toBeUndefined()
  })

  test("a pack that is not installed is refused", async () => {
    expect((await api("POST", "/start", ALICE(), { pack: "pp2" })).status).toBe(422)
    expect((await api("POST", "/start", ALICE(), { pack: "../etc" })).status).toBe(422)
  })

  test("anyone may start; the starter owns it and holds a seat", async () => {
    const r = await api("POST", "/start", ALICE(), { pack: "pp3" })
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ pack: "pp3", owner: "Alice", youAreOwner: true, seated: true })
    expect((await api("POST", "/start", BOB(), { pack: "pp1" })).status).toBe(409)
    const s = await until(
      () => api("GET", "/status", BOB()),
      (x) => x.body.state === "running"
    )
    expect(s.body).toMatchObject({
      owner: "Alice",
      youAreOwner: false,
      canStop: false,
      seated: false,
    })
    expect(JSON.stringify(s.body)).not.toContain("alice@x.test")
    const start = agent.received.find((c) => c.cmd === "start")
    expect(start?.pack).toBe("pp3")
  })

  test("authz: the owner is controller, a seated friend viewer, anyone else refused", async () => {
    const owner = await authz(ALICE())
    expect(owner.status).toBe(204)
    expect(owner.role).toBe("controller")

    const unseated = await authz(BOB())
    expect(unseated.status).toBe(403)
    expect(unseated.body).toContain("Not seated. Use the shelf.")
    expect(unseated.location).toBeNull()
    expect(unseated.setCookie).toBeNull()

    expect((await api("POST", "/join", BOB())).status).toBe(200)
    const viewer = await authz(BOB())
    expect(viewer.status).toBe(204)
    expect(viewer.role).toBe("viewer")

    expect((await authz()).status).toBe(403)
    expect((await authz(`${SHARED_SESSION_COOKIE}=garbage`)).status).toBe(403)
    expect((await authz(`${SHARED_SESSION_COOKIE}=planted; ${ALICE()}`)).status).toBe(401)
    const stranger = cookieOf("eve@x.test", "Eve")
    expect((await authz(stranger)).status).toBe(403)
  })

  test("the fake edge lets seated people through with their role", async () => {
    const asAlice = await fetch(`http://127.0.0.1:${edge.port}/`, { headers: { Cookie: ALICE() } })
    expect(await asAlice.text()).toContain('data-role="controller"')
    const asCarol = await fetch(`http://127.0.0.1:${edge.port}/`, { headers: { Cookie: CAROL() } })
    expect(asCarol.status).toBe(403)
    expect(await asCarol.text()).toContain("Not seated")
  })

  test("the cap holds, with the owner's seat counted", async () => {
    await redis.set(JACKBOX_KEYS.cap, "2")
    const full = await api("POST", "/join", CAROL())
    expect(full.status).toBe(409)
    expect(full.body.message).toBe("full")
    expect((await api("POST", "/leave", BOB())).status).toBe(204)
    expect((await api("POST", "/join", CAROL())).status).toBe(200)
    expect((await api("GET", "/status", CAROL())).body).toMatchObject({
      seated: true,
      seatsUsed: 2,
      cap: 2,
    })
    expect((await authz(BOB())).status).toBe(403)
  })

  test("more pages than the cap gets one trim to the cap", async () => {
    agent.pages = 5
    await until(
      async () => agent.received.filter((c) => c.cmd === "trim"),
      (t) => t.length > 0
    )
    await Bun.sleep(300)
    const trims = agent.received.filter((c) => c.cmd === "trim")
    expect(trims[0].n).toBe(2)
    expect(trims.length).toBe(1)
    agent.pages = 2
  })

  test("only the owner or Martin may stop; only Martin may kick and recheck", async () => {
    expect((await api("POST", "/stop", CAROL())).status).toBe(403)
    expect((await api("POST", "/restart", CAROL())).status).toBe(403)
    expect((await api("POST", "/kick", CAROL(), { email: "alice@x.test" })).status).toBe(403)
    expect((await api("POST", "/recheck", CAROL())).status).toBe(403)

    const m = await api("GET", "/status", MARTIN())
    expect(m.body).toMatchObject({ canStop: true, canModerate: true, youAreOwner: false })
    expect(m.body.seatHolders).toEqual(expect.arrayContaining(["alice@x.test", "carol@x.test"]))

    // No cooldown left over from earlier tests.
    await redis.del(JACKBOX_KEYS.rechecked)
    const before = rechecks()
    expect((await api("POST", "/kick", MARTIN(), { email: "Carol@x.test" })).status).toBe(204)
    expect((await authz(CAROL())).status).toBe(403)
    // Two pages are open and only Alice's seat is left: once the agent has had time to count a
    // closed page, the next heartbeat rechecks on its own.
    await Bun.sleep(300)
    expect(rechecks()).toBe(before)
    await settle()
    await until(
      async () => rechecks(),
      (n) => n === before + 1
    )
    expect((await api("POST", "/recheck", MARTIN())).status).toBe(204)
    await until(
      async () => rechecks(),
      (n) => n === before + 2
    )
  })

  test("someone kicked cannot take a seat again until Martin lets them back", async () => {
    const again = await api("POST", "/join", CAROL())
    expect(again.status).toBe(403)
    expect(again.body.message).toBe("You were removed from this game.")
    expect((await authz(CAROL())).status).toBe(403)
    expect((await api("GET", "/status", MARTIN())).body.kicked).toEqual(["carol@x.test"])
    expect((await api("GET", "/status", ALICE())).body.kicked).toBeUndefined()
    expect((await api("POST", "/unkick", ALICE(), { email: "carol@x.test" })).status).toBe(403)

    expect((await api("POST", "/unkick", MARTIN(), { email: "carol@x.test" })).status).toBe(204)
    expect((await api("POST", "/join", CAROL())).status).toBe(200)
    expect((await authz(CAROL())).status).toBe(204)
    expect((await api("GET", "/status", MARTIN())).body.kicked).toEqual([])
  })

  test("a seat given up while its page may be open rechecks at most once a minute", async () => {
    // The kick's recheck started the cooldown, so this one waits for it.
    const before = rechecks()
    expect((await api("POST", "/leave", CAROL())).status).toBe(204)
    expect(await redis.exists(JACKBOX_KEYS.recheckDue)).toBe(1)
    await settle()
    await Bun.sleep(400)
    expect(rechecks()).toBe(before)
    // Once the cooldown is over, the due recheck goes out.
    await redis.del(JACKBOX_KEYS.rechecked)
    await until(
      async () => rechecks(),
      (n) => n === before + 1
    )
    expect(await redis.exists(JACKBOX_KEYS.recheckDue)).toBe(0)
  })

  test("a lapsed seat counts as given up, and no recheck goes out with no extra page", async () => {
    await redis.del(JACKBOX_KEYS.rechecked)
    agent.pages = 1
    await redis.zadd(JACKBOX_KEYS.seats, Date.now() - 1, "bob@x.test")
    const before = rechecks()
    await until(
      async () => redis.zscore(JACKBOX_KEYS.seats, "bob@x.test"),
      (v) => v === null
    )
    await settle()
    await Bun.sleep(300)
    expect(rechecks()).toBe(before)
    expect(await redis.exists(JACKBOX_KEYS.recheckDue)).toBe(0)
    agent.pages = 2
  })

  test("a heartbeat replayed byte for byte is dropped", async () => {
    const service = getJackbox()
    if (!service) throw new Error("no service")
    const raw = JSON.stringify(
      buildReply(SECRET, {
        id: "replay-1",
        ts: Date.now(),
        sid: agent.sid,
        state: agent.state,
        pack: agent.pack,
        pages: agent.pages,
        err: null,
      })
    )
    expect(await service.handleReply(raw)).toBe(true)
    expect(await service.handleReply(raw)).toBe(false)
  })

  test("a session whose lock lapsed during an API outage is adopted, not stopped", async () => {
    const lock = await redis.get(JACKBOX_KEYS.lock)
    const stops = agent.received.filter((c) => c.cmd === "stop").length
    await redis.del(JACKBOX_KEYS.lock)
    const back = await until(
      () => redis.get(JACKBOX_KEYS.lock),
      (v) => v !== null
    )
    expect(back).toBe(lock)
    expect(await redis.pttl(JACKBOX_KEYS.lock)).toBeGreaterThan(60_000)
    await Bun.sleep(300)
    expect(agent.received.filter((c) => c.cmd === "stop").length).toBe(stops)
    expect(await stateOf(ALICE())).toBe("running")
    expect((await authz(ALICE())).role).toBe("controller")
  })

  test("start, stop and join are rate limited per user", async () => {
    let last = 0
    for (let i = 0; i < 4; i++) last = (await api("POST", "/start", DAVE(), { pack: "pp1" })).status
    expect(last).toBe(409)
    const limited = await api("POST", "/start", DAVE(), { pack: "pp1" })
    expect(limited.status).toBe(429)
    expect((await api("POST", "/stop", DAVE())).status).toBe(403)
    for (let i = 0; i < 3; i++) await api("POST", "/stop", DAVE())
    expect((await api("POST", "/stop", DAVE())).status).toBe(429)
    for (let i = 0; i < 20; i++) await api("POST", "/join", DAVE())
    expect((await api("POST", "/join", DAVE())).status).toBe(429)
    // Someone else is not affected.
    expect((await api("POST", "/join", BOB())).status).not.toBe(429)
  })

  test("a replayed or tampered command is refused by the agent", () => {
    const start = agent.received.find((c) => c.cmd === "start")
    const before = agent.received.length
    agent.onCommand(JSON.stringify(start))
    agent.onCommand(JSON.stringify({ ...start, id: "new-id" }))
    expect(agent.received.length).toBe(before)
    expect(agent.refused).toEqual(expect.arrayContaining(["replayed id", "bad signature"]))
  })

  test("restart goes back through starting to running", async () => {
    expect((await api("POST", "/restart", ALICE())).status).toBe(200)
    await until(
      () => stateOf(ALICE()),
      (s) => s !== "running"
    )
    await until(
      () => stateOf(ALICE()),
      (s) => s === "running"
    )
  })

  test("stop ejects: seats go, authz refuses, and the shelf is idle again", async () => {
    const r = await api("POST", "/stop", ALICE())
    expect(r.status).toBe(200)
    expect(r.body.seated).toBe(false)
    expect((await authz(ALICE())).status).toBe(403)
    expect((await api("POST", "/join", ALICE())).status).toBe(409)
    const s = await until(
      () => api("GET", "/status", BOB()),
      (x) => x.body.state === "idle"
    )
    expect(s.body).toMatchObject({ owner: null, pack: null, canStart: true })
    expect(await redis.exists(JACKBOX_KEYS.lock)).toBe(0)
  })

  test("Martin may stop someone else's session", async () => {
    expect((await api("POST", "/start", BOB(), { pack: "quiplash3" })).status).toBe(200)
    const stopped = await api("POST", "/stop", MARTIN())
    expect(stopped.status).toBe(200)
    expect(await redis.exists(JACKBOX_KEYS.session)).toBe(0)
    await until(
      () => stateOf(BOB()),
      (s) => s === "idle"
    )
  })

  test("a live session the API did not start, or no longer knows, is stopped as an orphan", async () => {
    expect((await api("POST", "/start", CAROL(), { pack: "pp1" })).status).toBe(200)
    await until(
      () => stateOf(CAROL()),
      (s) => s === "running"
    )
    expect(await redis.exists(JACKBOX_KEYS.kicked)).toBe(0)
    const stops = agent.received.filter((c) => c.cmd === "stop").length
    await redis.del(JACKBOX_KEYS.lock, JACKBOX_KEYS.session)
    await until(
      async () => agent.received.filter((c) => c.cmd === "stop").length,
      (n) => n > stops
    )
    await until(
      () => stateOf(CAROL()),
      (s) => s === "idle"
    )
    expect(await redis.exists(JACKBOX_KEYS.lock)).toBe(0)
  })
})

describe("jackbox API when not configured", () => {
  test("every route is a 404", async () => {
    const keep = process.env.JACKBOX_CMD_SECRET
    Reflect.deleteProperty(process.env, "JACKBOX_CMD_SECRET")
    resetJackbox()
    try {
      const { requireJackbox } = await import("../../src/jackbox/runtime")
      expect(() => requireJackbox()).toThrow("Not found")
      expect(startJackbox()).toBeNull()
    } finally {
      if (keep !== undefined) process.env.JACKBOX_CMD_SECRET = keep
      resetJackbox()
    }
  })
})
