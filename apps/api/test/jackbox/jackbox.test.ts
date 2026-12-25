import "@cnet/core/env"
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { request as httpRequest, type Server } from "node:http"
import { HOST_SESSION_COOKIE, SHARED_SESSION_COOKIE } from "@cnet/core/access/session-cookie"
import type { Revocations } from "@cnet/core/auth/revocation"
import {
  buildReply,
  JACKBOX_KEY_PREFIXES,
  JACKBOX_KEYS,
  JACKBOX_REPLY_CHANNEL,
} from "@cnet/core/jackbox/protocol"
import {
  SEAT_COOKIE,
  SEAT_EXCHANGE_PATH,
  type SeatClaims,
  SHELF_COOKIE,
  type ShelfClaims,
  signSeatToken,
} from "@cnet/core/jackbox/seat"
import { Redis } from "ioredis"
import jwt from "jsonwebtoken"
import { createAuthzServer } from "../../src/jackbox/authz-server"
import { getJackbox, resetJackbox, startJackbox } from "../../src/jackbox/runtime"
import { closeRedis } from "../../src/lib/redis-client"
import { refreshRevocations, startRevocations, stopRevocations } from "../../src/lib/revocations"
import { createApp } from "../../src/server"
import { FakeAgent } from "./fake-agent"
import { type FakeEdge, startFakeEdge } from "./fake-edge"

/*
 * The Jackbox API end to end against a real Redis: the Express routes, the reply subscriber,
 * the authz listener and seat exchange, the shelf host's hand-off, a fake launch agent on the
 * command channel, and a fake edge that asks authz the way the edge VM's Caddy does.
 *
 * Three cookies, as in production: the main sign-in (martin.test only), the shelf session the
 * hand-off sets (jackbox.martin.test only), and the seat cookie the exchange sets (the stream
 * host only). Each is checked where it belongs and ignored everywhere else.
 */

const REDIS_URL = process.env.REDIS_URL
const SECRET = "jackbox-test-secret-0123456789abcdef"
const SEAT = "jackbox-test-seat-secret-fedcba9876543210"
const AUTH = "jackbox-test-auth-secret"
const SITE = "https://martin.test"
const SHELF_ORIGIN = "https://jackbox.martin.test"
const SHELF_URL = `${SHELF_ORIGIN}/`

const ENV: Record<string, string> = {
  NODE_ENV: "production",
  ALLOWED_PAGE_ORIGINS: `${SITE},${SHELF_ORIGIN}`,
  AUTH_SECRET: AUTH,
  NEXT_PUBLIC_SITE_URL: SITE,
  JACKBOX_URL: SHELF_URL,
  JACKBOX_SEAT_SECRET: SEAT,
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

/** Each test sign-in has a session id, so it can be revoked on its own. */
const sidOf = (email: string) => `sid-${email}`
const token = (email: string, name: string) =>
  jwt.sign({ id: email, sub: email, email, name, sid: sidOf(email) }, AUTH, { expiresIn: 600 })
/** The main sign-in cookie, as martin.test has it. */
const mainOf = (email: string, name = email.split("@")[0]) =>
  `${HOST_SESSION_COOKIE}=${token(email, name)}`

/** The shelf session cookies, one per person, from the real hand-off in beforeAll. */
const shelves = new Map<string, string>()
const shelfOf = (email: string) => {
  const cookie = shelves.get(email)
  if (!cookie) throw new Error(`no shelf session for ${email}`)
  return cookie
}
const ALICE = () => shelfOf("alice@x.test")
const BOB = () => shelfOf("bob@x.test")
const CAROL = () => shelfOf("carol@x.test")
const MARTIN = () => shelfOf("martin@x.test")
const DAVE = () => shelfOf("dave@x.test")

/** The revocation list the API reads, changed by the tests and loaded again on demand. */
const revoked: { sids: Set<string>; cutoffs: Map<string, number> } = {
  sids: new Set(),
  cutoffs: new Map(),
}
const loadRevoked = async (): Promise<Revocations> => ({
  sids: new Set(revoked.sids),
  cutoffs: new Map(revoked.cutoffs),
})

/** `name=value` from an answer's Set-Cookie headers, or null. */
function cookieFrom(res: Response, name: string): string | null {
  const line = res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))
  return line ? line.split(";")[0] : null
}

const futureMs = (ms: number) => Date.now() + ms

/** A token of any kind, signed with the seat key (or another), for forging tests. */
function forge(claims: Partial<SeatClaims> & Partial<ShelfClaims>, key = SEAT): string {
  return signSeatToken(key, {
    typ: "seat",
    gsid: "nope",
    email: "bob@x.test",
    name: "Bob",
    role: "viewer",
    asid: null,
    aiat: null,
    exp: futureMs(60_000),
    jti: crypto.randomUUID(),
    ...claims,
  } as SeatClaims)
}

let server: Server
let base = ""
let authzUrl = ""
let seatUrl = ""
let jackbox: ReturnType<typeof startJackbox>
let agent: FakeAgent
let edge: FakeEdge
/* Seat cookies kept between tests, as a browser keeps them. */
let carolSeat = ""
let aliceSeat = ""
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

/** POST /jackbox/handoff with the main sign-in cookie. */
async function handoff(main?: string) {
  return api("POST", "/handoff", main)
}

/** The shelf host's claim, as the hand-off page's form post makes it. */
async function claim(code: string | undefined, origin = SITE) {
  return fetch(`${base}/jackbox/claim`, {
    method: "POST",
    redirect: "manual",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Sec-Fetch-Site": "same-site",
      "Sec-Fetch-Mode": "navigate",
      Origin: origin,
    },
    body: code === undefined ? "" : new URLSearchParams({ code }).toString(),
  })
}

/** The seat exchange, as the shelf's fetch reaches authz through the edge. */
async function exchange(ticket: string, origin: string | null = SHELF_ORIGIN) {
  return fetch(seatUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain", ...(origin ? { Origin: origin } : {}) },
    body: ticket,
  })
}

/** Join (or renew) and spend the ticket: the stream host's seat cookie, as `name=value`. */
async function takeSeat(shelf: string): Promise<string> {
  const joined = await api("POST", "/join", shelf)
  if (joined.status !== 200) throw new Error(`join ${joined.status}`)
  const res = await exchange(joined.body.ticket)
  const cookie = cookieFrom(res, SEAT_COOKIE)
  if (res.status !== 204 || !cookie) throw new Error(`exchange ${res.status}`)
  return cookie
}

const lockSid = async () => JSON.parse((await redis.get(JACKBOX_KEYS.lock)) ?? "{}").sid as string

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
    seatUrl = `http://127.0.0.1:${a.port}/jackbox/seat`
    edge = startFakeEdge(authzUrl)
    await startRevocations(loadRevoked)
    // Everyone gets a shelf session the way a browser does: the hand-off, then the claim.
    for (const [email, name] of [
      ["alice@x.test", "Alice"],
      ["bob@x.test", "Bob"],
      ["carol@x.test", "Carol"],
      ["martin@x.test", "Martin"],
      ["dave@x.test", "Dave"],
    ]) {
      const code = await handoff(mainOf(email, name))
      if (code.status !== 200) throw new Error(`handoff ${code.status}`)
      const cookie = cookieFrom(await claim(code.body.code), SHELF_COOKIE)
      if (!cookie) throw new Error("no shelf cookie")
      shelves.set(email, cookie)
    }
    agent = new FakeAgent({
      redisUrl: REDIS_URL as string,
      secret: SECRET,
      heartbeatMs: 100,
      stepMs: 150,
    })
  })

  afterAll(async () => {
    stopRevocations()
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

  test("needs a shelf session, and refuses the shelf cookie sent twice", async () => {
    expect((await api("GET", "/status")).status).toBe(401)
    expect((await api("GET", "/status", `${ALICE()}; ${BOB()}`)).status).toBe(401)
    expect((await api("GET", "/status", ALICE())).status).toBe(200)
  })

  test("the main sign-in, old or new, does not sign in the shelf's routes", async () => {
    const t = token("alice@x.test", "Alice")
    expect((await api("GET", "/status", mainOf("alice@x.test"))).status).toBe(401)
    expect((await api("GET", "/status", `${SHARED_SESSION_COOKIE}=${t}`)).status).toBe(401)
    expect((await api("GET", "/status", `__Secure-authjs.session-token=${t}`)).status).toBe(401)
    // A bearer token is not read either.
    const bearer = await fetch(`${base}/jackbox/status`, {
      headers: { Authorization: `Bearer ${t}`, "Sec-Fetch-Site": "same-origin" },
    })
    expect(bearer.status).toBe(401)
  })

  test("a shelf session forged, expired or of another kind is refused", async () => {
    const shelfClaims = { typ: "shelf" as const, email: "alice@x.test" }
    expect((await api("GET", "/status", `${SHELF_COOKIE}=garbage`)).status).toBe(401)
    const otherKey = forge(shelfClaims, "another-key")
    expect((await api("GET", "/status", `${SHELF_COOKIE}=${otherKey}`)).status).toBe(401)
    const expired = forge({ ...shelfClaims, exp: Date.now() - 1 })
    expect((await api("GET", "/status", `${SHELF_COOKIE}=${expired}`)).status).toBe(401)
    const code = forge({ ...shelfClaims, typ: "handoff", exp: futureMs(10_000) })
    expect((await api("GET", "/status", `${SHELF_COOKIE}=${code}`)).status).toBe(401)
  })

  test("hand-off: a code needs the main sign-in, and only that", async () => {
    expect((await handoff()).status).toBe(401)
    expect((await handoff(ALICE())).status).toBe(401)
    expect((await handoff(mainOf("eve@x.test"))).status).toBe(403)
    const ok = await handoff(mainOf("alice@x.test", "Alice"))
    expect(ok.status).toBe(200)
    expect(typeof ok.body.code).toBe("string")
  })

  test("claim: from the main site only, once, within its life", async () => {
    const { code } = (await handoff(mainOf("alice@x.test", "Alice"))).body
    // From the shelf itself (or anywhere but the main site): refused, and the code is kept.
    const wrong = await claim(code, SHELF_ORIGIN)
    expect(wrong.status).toBe(403)
    expect(cookieFrom(wrong, SHELF_COOKIE)).toBeNull()

    const ok = await claim(code)
    expect(ok.status).toBe(303)
    expect(ok.headers.get("location")).toBe(SHELF_URL)
    expect(ok.headers.get("referrer-policy")).toBe("no-referrer")
    expect(ok.headers.get("cache-control")).toBe("no-store")
    const set = ok.headers.getSetCookie()
    const shelf = set.find((c) => c.startsWith(`${SHELF_COOKIE}=`)) ?? ""
    expect(shelf).toContain("Path=/")
    expect(shelf).toContain("Secure")
    expect(shelf).toContain("HttpOnly")
    expect(shelf).toContain("SameSite=Lax")
    expect(shelf).not.toContain("Domain")
    // The old shared sign-in is expired on the main site's domain.
    const old = set.find((c) => c.startsWith(`${SHARED_SESSION_COOKIE}=`)) ?? ""
    expect(old).toContain("Domain=martin.test")
    expect(old).toContain("Max-Age=0")
    const cookie = cookieFrom(ok, SHELF_COOKIE) ?? ""
    expect((await api("GET", "/status", cookie)).status).toBe(200)

    // Once only.
    expect((await claim(code)).status).toBe(403)
  })

  test("claim: an expired, forged or wrong kind of code is refused", async () => {
    const mine = { typ: "handoff" as const, email: "alice@x.test" }
    expect((await claim(forge({ ...mine, exp: Date.now() - 1 }))).status).toBe(403)
    expect((await claim(forge({ ...mine, exp: futureMs(60_000) }))).status).toBe(403)
    expect((await claim(forge({ ...mine, exp: futureMs(10_000) }, "another-key"))).status).toBe(403)
    expect((await claim(ALICE().split("=")[1])).status).toBe(403)
    expect((await claim(undefined)).status).toBe(403)
    expect((await claim("x".repeat(5000))).status).toBe(413)
    // Off the allowlist since the code was made: refused too.
    const { code } = (await handoff(mainOf("dave@x.test", "Dave"))).body
    const keep = process.env.VAULT_ALLOWLIST
    process.env.VAULT_ALLOWLIST = JSON.stringify([{ email: "martin@x.test", role: "super" }])
    try {
      expect((await claim(code)).status).toBe(403)
    } finally {
      process.env.VAULT_ALLOWLIST = keep
    }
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

  test("authz: only a seat cookie counts; the owner controls, a seated friend views", async () => {
    const owner = await authz(await takeSeat(ALICE()))
    expect(owner.status).toBe(204)
    expect(owner.role).toBe("controller")

    // Bob holds no seat: a seat cookie for him, even one signed with the right key, is refused.
    const gsid = await lockSid()
    const unseated = await authz(`${SEAT_COOKIE}=${forge({ gsid })}`)
    expect(unseated.status).toBe(403)
    expect(unseated.body).toContain("Not seated. Use the shelf.")
    expect(unseated.location).toBeNull()
    expect(unseated.setCookie).toBeNull()

    const bob = await takeSeat(BOB())
    const viewer = await authz(bob)
    expect(viewer.status).toBe(204)
    expect(viewer.role).toBe("viewer")
    // A seat cookie that says controller is still only a viewer unless the lock says so.
    const claimsController = await authz(`${SEAT_COOKIE}=${forge({ gsid, role: "controller" })}`)
    expect(claimsController.role).toBe("viewer")

    expect((await authz()).status).toBe(403)
    expect((await authz(`${SEAT_COOKIE}=garbage`)).status).toBe(403)
    expect((await authz(`${SEAT_COOKIE}=planted; ${bob}`)).status).toBe(401)
    // Neither sign-in cookie counts here, only the seat.
    expect((await authz(mainOf("alice@x.test"))).status).toBe(403)
    expect((await authz(ALICE())).status).toBe(403)
    // A ticket is not a seat cookie.
    const ticket = (await api("POST", "/join", BOB())).body.ticket
    expect((await authz(`${SEAT_COOKIE}=${ticket}`)).status).toBe(403)
  })

  test("seat exchange: from the shelf only, once, within its life", async () => {
    const { ticket } = (await api("POST", "/join", BOB())).body
    const fromSite = await exchange(ticket, SITE)
    expect(fromSite.status).toBe(403)
    expect(fromSite.headers.get("access-control-allow-origin")).toBeNull()
    expect(fromSite.headers.getSetCookie()).toEqual([])
    expect((await exchange(ticket, null)).status).toBe(403)

    const ok = await exchange(ticket)
    expect(ok.status).toBe(204)
    expect(ok.headers.get("access-control-allow-origin")).toBe(SHELF_ORIGIN)
    expect(ok.headers.get("access-control-allow-credentials")).toBe("true")
    expect(ok.headers.get("referrer-policy")).toBe("no-referrer")
    const set = ok.headers.getSetCookie()
    expect(set.length).toBe(1)
    expect(set[0]).toStartWith(`${SEAT_COOKIE}=`)
    expect(set[0]).toContain("Path=/")
    expect(set[0]).toContain("Secure; HttpOnly; SameSite=Strict")
    expect(set[0]).not.toContain("Domain")

    const replay = await exchange(ticket)
    expect(replay.status).toBe(403)
    // Refused, but from the shelf, so the shelf may read that it was.
    expect(replay.headers.get("access-control-allow-origin")).toBe(SHELF_ORIGIN)
    expect(replay.headers.getSetCookie()).toEqual([])

    const gsid = await lockSid()
    const mine = { typ: "ticket" as const, gsid }
    expect((await exchange(forge({ ...mine, exp: Date.now() - 1 }))).status).toBe(403)
    expect((await exchange(forge({ ...mine, exp: futureMs(60_000) }))).status).toBe(403)
    expect((await exchange(forge({ ...mine, exp: futureMs(10_000) }, "another-key"))).status).toBe(
      403
    )
    expect((await exchange(forge({ gsid }))).status).toBe(403)
    const tooLong = await exchange("x".repeat(5000))
    expect(tooLong.status).toBe(413)
    expect(tooLong.headers.get("access-control-allow-origin")).toBe(SHELF_ORIGIN)
    expect((await fetch(seatUrl)).status).toBe(404)
  })

  test("seat exchange: a live ticket from any other origin is neither named nor seated", async () => {
    const { ticket } = (await api("POST", "/join", BOB())).body
    const hostile = [
      "https://evil.example",
      "https://martin.test.evil.example",
      "https://evilmartin.test",
      "https://jackbox.martin.test.evil.example",
      "http://martin.test",
      SITE,
      "http://jackbox.martin.test",
      "null",
      "https://jackbox.martin.test:8443",
      "https://JACKBOX.Martin.Test",
      "https://jackbox.martin.test.",
      "https://jackbox.martin.test/",
      `${SHELF_ORIGIN}, https://evil.example`,
      null,
    ]
    for (const [i, origin] of hostile.entries()) {
      // Each from its own address, so the exchange's rate limit is not what refuses it.
      const r = await fetch(seatUrl, {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
          "CF-Connecting-IP": `198.51.100.${i + 1}`,
          ...(origin === null ? {} : { Origin: origin }),
        },
        body: ticket,
      })
      expect(r.status).toBe(403)
      expect(r.headers.get("access-control-allow-origin")).toBeNull()
      expect(r.headers.get("access-control-allow-credentials")).toBeNull()
      expect(r.headers.get("vary")).toBe("Origin")
      expect(r.headers.getSetCookie()).toEqual([])
    }
    // None of them spent it: the shelf still can.
    const ok = await exchange(ticket)
    expect(ok.status).toBe(204)
    expect(ok.headers.get("access-control-allow-origin")).toBe(SHELF_ORIGIN)
  })

  test("seat exchange: a body over the cap is refused unread, whatever its framing", async () => {
    // Declared too long: refused on the header alone, before the body is read.
    const declared = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(
        seatUrl,
        {
          method: "POST",
          headers: { Origin: SHELF_ORIGIN, "Content-Length": "100000" },
        },
        (res) => {
          res.resume()
          resolve(res.statusCode ?? 0)
        }
      )
      req.on("error", reject)
      req.write("x".repeat(10)) // the rest never comes
    })
    expect(declared).toBe(413)
    // Chunked, with no length: cut off once it passes the cap.
    const chunked = await new Promise<number>((resolve) => {
      const req = httpRequest(
        seatUrl,
        { method: "POST", headers: { Origin: SHELF_ORIGIN } },
        (res) => {
          res.resume()
          resolve(res.statusCode ?? 0)
        }
      )
      req.on("error", () => resolve(-1))
      for (let i = 0; i < 4; i++) req.write("y".repeat(1024))
      req.end()
    })
    expect(chunked).toBe(413)
  })

  test("seat exchange: rate limited per address and in all", async () => {
    const service = getJackbox()
    if (!service) throw new Error("no service")
    const limited = createAuthzServer(service, { perAddress: 2, total: 3, windowMs: 60_000 })
    await new Promise<void>((resolve) => limited.listen(0, "127.0.0.1", () => resolve()))
    const addr = limited.address()
    if (!addr || typeof addr === "string") throw new Error("no port")
    const url = `http://127.0.0.1:${addr.port}${SEAT_EXCHANGE_PATH}`
    const post = (ip: string) =>
      fetch(url, {
        method: "POST",
        headers: { Origin: SHELF_ORIGIN, "CF-Connecting-IP": ip, "Content-Type": "text/plain" },
        body: "not-a-ticket",
      })
    try {
      expect((await post("1.1.1.1")).status).toBe(403)
      expect((await post("1.1.1.1")).status).toBe(403)
      const third = await post("1.1.1.1")
      expect(third.status).toBe(429)
      expect(Number(third.headers.get("retry-after"))).toBeGreaterThan(0)
      expect(third.headers.get("access-control-allow-origin")).toBe(SHELF_ORIGIN)
      // Another address has its own count, until the total runs out.
      expect((await post("2.2.2.2")).status).toBe(403)
      expect((await post("3.3.3.3")).status).toBe(429)
    } finally {
      limited.closeAllConnections?.()
      await new Promise<void>((resolve) => limited.close(() => resolve()))
    }
  })

  test("the fake edge passes the exchange through and lets seated people in", async () => {
    const { ticket } = (await api("POST", "/join", ALICE())).body
    const res = await fetch(`http://127.0.0.1:${edge.port}/_jbx/seat`, {
      method: "POST",
      headers: { "Content-Type": "text/plain", Origin: SHELF_ORIGIN },
      body: ticket,
    })
    expect(res.status).toBe(204)
    const seat = cookieFrom(res, SEAT_COOKIE) ?? ""
    const asAlice = await fetch(`http://127.0.0.1:${edge.port}/`, { headers: { Cookie: seat } })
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
    const bobSeat = await takeSeat(BOB())
    expect((await api("POST", "/leave", BOB())).status).toBe(204)
    carolSeat = await takeSeat(CAROL())
    expect((await api("GET", "/status", CAROL())).body).toMatchObject({
      seated: true,
      seatsUsed: 2,
      cap: 2,
    })
    // Bob's seat cookie is still in date, but his seat is gone: refused.
    expect((await authz(bobSeat)).status).toBe(403)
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
    expect((await authz(carolSeat)).status).toBe(204)
    expect((await api("POST", "/kick", MARTIN(), { email: "Carol@x.test" })).status).toBe(204)
    // Her seat cookie has minutes left, and stops working at once.
    expect((await authz(carolSeat)).status).toBe(403)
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
    expect((await authz(carolSeat)).status).toBe(403)
    // A ticket she still had from before the kick is no good either.
    const gsid = await lockSid()
    const early = forge({ typ: "ticket", gsid, email: "carol@x.test", exp: futureMs(10_000) })
    expect((await exchange(early)).status).toBe(403)
    expect((await api("GET", "/status", MARTIN())).body.kicked).toEqual(["carol@x.test"])
    expect((await api("GET", "/status", ALICE())).body.kicked).toBeUndefined()
    expect((await api("POST", "/unkick", ALICE(), { email: "carol@x.test" })).status).toBe(403)

    expect((await api("POST", "/unkick", MARTIN(), { email: "carol@x.test" })).status).toBe(204)
    carolSeat = await takeSeat(CAROL())
    expect((await authz(carolSeat)).status).toBe(204)
    expect((await api("GET", "/status", MARTIN())).body.kicked).toEqual([])
  })

  test("revoking the main sign-in ends its shelf session and its seat", async () => {
    const main = mainOf("carol@x.test", "Carol")
    // By session id: that one sign-in.
    revoked.sids.add(sidOf("carol@x.test"))
    await refreshRevocations()
    try {
      expect((await authz(carolSeat)).status).toBe(403)
      expect((await api("GET", "/status", CAROL())).status).toBe(403)
      expect((await api("POST", "/join", CAROL())).status).toBe(403)
      expect((await handoff(main)).status).toBe(401)
    } finally {
      revoked.sids.clear()
      await refreshRevocations()
    }
    expect((await authz(carolSeat)).status).toBe(204)

    // By email ("sign out everywhere"): every sign-in issued up to the cutoff.
    revoked.cutoffs.set("carol@x.test", Math.floor(Date.now() / 1000) + 1)
    await refreshRevocations()
    try {
      expect((await authz(carolSeat)).status).toBe(403)
      expect((await api("GET", "/status", CAROL())).status).toBe(403)
    } finally {
      revoked.cutoffs.clear()
      await refreshRevocations()
    }

    // Off the allowlist: the same.
    const keep = process.env.VAULT_ALLOWLIST
    process.env.VAULT_ALLOWLIST = JSON.stringify([{ email: "martin@x.test", role: "super" }])
    try {
      expect((await authz(carolSeat)).status).toBe(403)
      expect((await api("GET", "/status", CAROL())).status).toBe(403)
    } finally {
      process.env.VAULT_ALLOWLIST = keep
    }
    expect((await authz(carolSeat)).status).toBe(204)
  })

  test("when revocations cannot be read, authz and the shelf fail closed", async () => {
    const { ticket } = (await api("POST", "/join", CAROL())).body
    await startRevocations(async () => {
      throw new Error("db down")
    })
    try {
      expect((await authz(carolSeat)).status).toBe(503)
      expect((await api("GET", "/status", CAROL())).status).toBe(503)
      expect((await exchange(ticket)).status).toBe(503)
      const { code } = (await handoff(mainOf("martin@x.test", "Martin"))).body ?? {}
      expect(code).toBeUndefined()
    } finally {
      await startRevocations(loadRevoked)
    }
    expect((await authz(carolSeat)).status).toBe(204)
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
    expect((await authz(await takeSeat(ALICE()))).role).toBe("controller")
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
    aliceSeat = await takeSeat(ALICE())
    expect((await authz(aliceSeat)).status).toBe(204)
    const r = await api("POST", "/stop", ALICE())
    expect(r.status).toBe(200)
    expect(r.body.seated).toBe(false)
    expect((await authz(aliceSeat)).status).toBe(403)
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
    // A seat cookie from the last game does not carry over, even once she sits in this one.
    expect((await api("POST", "/join", ALICE())).status).toBe(200)
    expect((await authz(aliceSeat)).status).toBe(403)
    expect((await authz(await takeSeat(ALICE()))).status).toBe(204)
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
