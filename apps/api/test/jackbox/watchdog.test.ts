import { describe, expect, test } from "bun:test"
import { jackboxConfig } from "../../src/jackbox/config"
import { adoptable, shelfState, stopFinished } from "../../src/jackbox/service"
import type { JackboxLock, StoredState } from "../../src/jackbox/store"
import { watchdog } from "../../src/jackbox/watchdog"

const NOW = 1_800_000_000_000
const MIN = 60_000
const lock: JackboxLock = { owner: "a@x", ownerName: "A", pack: "pp1", sid: "s1", startedAt: NOW }
const running = { sid: "s1", state: "running" as const, pages: 2 }
const agent = (over: Partial<StoredState> = {}): StoredState => ({
  sid: "s1",
  state: "running",
  pack: "pp1",
  pages: 1,
  err: null,
  at: NOW,
  ...over,
})

describe("jackbox watchdog", () => {
  test("a running session with viewers is left alone and clears the idle mark", () => {
    expect(watchdog({ now: NOW + MIN, lock, reply: running, cap: 6, zeroSince: NOW })).toEqual({
      zeroSince: null,
    })
  })

  test("four hours after start it stops", () => {
    const r = watchdog({ now: NOW + 240 * MIN, lock, reply: running, cap: 6, zeroSince: null })
    expect(r.stop).toEqual({ sid: "s1", reason: "max-time" })
  })

  test("no pages starts the idle clock, and 20 minutes of it stops", () => {
    const idle = { ...running, pages: 0 }
    expect(watchdog({ now: NOW + MIN, lock, reply: idle, cap: 6, zeroSince: null })).toEqual({
      zeroSince: NOW + MIN,
    })
    expect(
      watchdog({ now: NOW + 19 * MIN, lock, reply: idle, cap: 6, zeroSince: NOW }).stop
    ).toBeUndefined()
    expect(
      watchdog({ now: NOW + 20 * MIN, lock, reply: idle, cap: 6, zeroSince: NOW }).stop
    ).toEqual({
      sid: "s1",
      reason: "idle",
    })
  })

  test("more pages than the cap asks for a trim to the cap", () => {
    expect(
      watchdog({ now: NOW, lock, reply: { ...running, pages: 8 }, cap: 6, zeroSince: null })
    ).toEqual({ trim: 6, zeroSince: null })
  })

  test("a stale sid or a stopping lock is ignored", () => {
    expect(
      watchdog({ now: NOW, lock, reply: { ...running, sid: "old" }, cap: 6, zeroSince: null })
    ).toEqual({})
    const stopping = { ...lock, stopping: true }
    expect(
      watchdog({ now: NOW + 300 * MIN, lock: stopping, reply: running, cap: 6, zeroSince: null })
    ).toEqual({})
  })

  test("a session the agent runs with no lock is stopped", () => {
    expect(
      watchdog({ now: NOW, lock: null, reply: running, cap: 6, zeroSince: null }).stop
    ).toEqual({
      sid: "s1",
      reason: "orphan",
    })
    const idle = { sid: null, state: "idle" as const, pages: 0 }
    expect(watchdog({ now: NOW, lock: null, reply: idle, cap: 6, zeroSince: null })).toEqual({})
  })
})

describe("jackbox shelf state", () => {
  test("follows the lock and the agent", () => {
    expect(shelfState(null, null)).toBe("offline")
    expect(shelfState(lock, null)).toBe("offline")
    expect(shelfState(null, agent({ sid: null, state: "idle" }))).toBe("idle")
    expect(shelfState(null, agent({ sid: null, state: "error" }))).toBe("error")
    expect(shelfState(null, agent())).toBe("stopping")
    expect(shelfState(lock, agent({ sid: null, state: "idle" }))).toBe("starting")
    expect(shelfState(lock, agent({ state: "starting" }))).toBe("starting")
    expect(shelfState(lock, agent())).toBe("running")
    expect(shelfState({ ...lock, stopping: true }, agent())).toBe("stopping")
    expect(shelfState({ ...lock, stopping: true }, agent({ state: "resetting" }))).toBe("resetting")
  })
})

describe("jackbox stop", () => {
  test("idle ends a stop once the agent was seen stopping, or after the grace", () => {
    const stopping = { ...lock, stopping: true, stopAt: NOW }
    expect(stopFinished(stopping, NOW + 1000)).toBe(false)
    expect(stopFinished({ ...stopping, stopSeen: true }, NOW + 1000)).toBe(true)
    expect(stopFinished(stopping, NOW + 15_000)).toBe(true)
  })
})

describe("jackbox config", () => {
  const ON = { JACKBOX_CMD_SECRET: "cmd", JACKBOX_SEAT_SECRET: "seat" }

  test("is off unless both the command secret and the seat secret are set", () => {
    expect(jackboxConfig({})).toBeNull()
    expect(jackboxConfig({ JACKBOX_CMD_SECRET: "x" })).toBeNull()
    expect(jackboxConfig({ JACKBOX_SEAT_SECRET: "x" })).toBeNull()
    const on = jackboxConfig(ON)
    expect(on?.defaultCap).toBe(6)
    expect(on?.authzHost).toBe("127.0.0.1")
    expect(on?.authzPort).toBe(4005)
    expect(on?.shelfOrigin).toBe("https://jackbox.martin.cam")
    expect(on?.siteOrigin).toBe("https://martin.cam")
    expect(on?.shelfUrl).toBe("https://jackbox.martin.cam/")
  })

  test("refuses a seat secret that is another secret", () => {
    expect(jackboxConfig({ ...ON, JACKBOX_SEAT_SECRET: "cmd" })).toBeNull()
    expect(jackboxConfig({ ...ON, AUTH_SECRET: "seat" })).toBeNull()
    expect(jackboxConfig({ ...ON, NEXTAUTH_SECRET: "seat" })).toBeNull()
  })

  test("reads the cap, packs, port and origins", () => {
    const on = jackboxConfig({
      ...ON,
      JACKBOX_VIEWER_CAP: "8",
      JACKBOX_PACKS: "pp1,pp2",
      JACKBOX_AUTHZ_PORT: "4100",
      JACKBOX_URL: "http://jackbox.cnet.localhost:8080/",
      NEXT_PUBLIC_SITE_URL: "http://cnet.localhost:8080",
    })
    expect(on?.defaultCap).toBe(8)
    expect([...(on?.packs ?? [])]).toEqual(["pp1", "pp2"])
    expect(on?.authzPort).toBe(4100)
    expect(on?.shelfOrigin).toBe("http://jackbox.cnet.localhost:8080")
    expect(on?.siteOrigin).toBe("http://cnet.localhost:8080")
    expect(jackboxConfig({ ...ON, JACKBOX_VIEWER_CAP: "zero" })?.defaultCap).toBe(6)
  })
})

describe("jackbox session adoption", () => {
  const record = { owner: "a@x", ownerName: "A", pack: "pp1", sid: "s1", startedAt: NOW }
  const live = { sid: "s1", state: "running" as const, pack: "pp1" }

  test("a live heartbeat for the session the API started is adopted", () => {
    expect(adoptable(record, live, NOW + 10 * MIN)).toBe(true)
    expect(adoptable(record, { ...live, state: "starting", pack: null }, NOW + MIN)).toBe(true)
  })

  test("anything else is an orphan: no record, another sid or pack, not live, or too old", () => {
    expect(adoptable(null, live, NOW)).toBe(false)
    expect(adoptable(record, { ...live, sid: "s2" }, NOW)).toBe(false)
    expect(adoptable(record, { ...live, sid: null }, NOW)).toBe(false)
    expect(adoptable(record, { ...live, pack: "pp3" }, NOW)).toBe(false)
    expect(adoptable(record, { ...live, state: "stopping" }, NOW)).toBe(false)
    expect(adoptable(record, live, NOW + 240 * MIN)).toBe(false)
  })
})
