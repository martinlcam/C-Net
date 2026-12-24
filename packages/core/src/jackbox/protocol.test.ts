import { describe, expect, test } from "bun:test"
import { findPack, installedPackIds, JACKBOX_PACKS, PACK_ID_RE } from "./packs"
import {
  buildCommand,
  buildReply,
  canonicalJson,
  parseCommand,
  parseReply,
  SeenIds,
  signMessage,
} from "./protocol"
import {
  isJackboxHost,
  jackboxEnabled,
  jackboxSeatExchangeUrl,
  jackboxStreamUrl,
  jackboxUrl,
} from "./settings"

const SECRET = "s".repeat(64)
const NOW = 1_800_000_000_000

const reply = (over: Record<string, unknown> = {}) =>
  buildReply(SECRET, {
    id: "r-1",
    ts: NOW,
    sid: "sess-1",
    state: "running",
    pack: "pp7",
    pages: 2,
    err: null,
    ...over,
  } as Parameters<typeof buildReply>[1])

describe("packs", () => {
  test("every id is valid and unique", () => {
    const ids = JACKBOX_PACKS.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(PACK_ID_RE.test(id)).toBe(true)
  })

  test("findPack and installedPackIds", () => {
    expect(findPack("pp3")?.title).toBe("Party Pack 3")
    expect(findPack("nope")).toBeNull()
    expect(findPack(undefined)).toBeNull()
    expect(installedPackIds({}).size).toBe(JACKBOX_PACKS.length)
    expect([...installedPackIds({ JACKBOX_PACKS: "pp1, pp7,bogus" })]).toEqual(["pp1", "pp7"])
  })
})

describe("protocol", () => {
  test("canonical JSON sorts keys and drops undefined", () => {
    expect(canonicalJson({ b: 1, a: { d: undefined, c: [2, { z: 1, y: 2 }] } })).toBe(
      '{"a":{"c":[2,{"y":2,"z":1}]},"b":1}'
    )
  })

  test("the signature ignores sig and key order", () => {
    expect(signMessage(SECRET, { a: 1, b: 2 })).toBe(signMessage(SECRET, { b: 2, a: 1, sig: "x" }))
  })

  test("a well-formed reply passes", () => {
    const r = parseReply(JSON.stringify(reply()), SECRET, NOW)
    expect(r.ok).toBe(true)
  })

  test("a reply with a wrong secret, tampered field or extra field fails", () => {
    expect(parseReply(JSON.stringify(reply()), "other", NOW).ok).toBe(false)
    expect(parseReply(JSON.stringify({ ...reply(), pages: 5 }), SECRET, NOW).ok).toBe(false)
    expect(parseReply(JSON.stringify({ ...reply(), extra: 1 }), SECRET, NOW).ok).toBe(false)
    expect(parseReply(JSON.stringify(reply({ state: "dancing" })), SECRET, NOW).ok).toBe(false)
    expect(parseReply(JSON.stringify(reply({ pack: "../x" })), SECRET, NOW).ok).toBe(false)
    expect(parseReply("[]", SECRET, NOW).ok).toBe(false)
    expect(parseReply("x".repeat(3000), SECRET, NOW).ok).toBe(false)
  })

  test("a reply outside the 60 s window fails", () => {
    expect(parseReply(JSON.stringify(reply()), SECRET, NOW + 61_000).ok).toBe(false)
    expect(parseReply(JSON.stringify(reply()), SECRET, NOW - 61_000).ok).toBe(false)
    expect(parseReply(JSON.stringify(reply()), SECRET, NOW + 59_000).ok).toBe(true)
  })

  test("commands round-trip and are checked", () => {
    const cmd = buildCommand(SECRET, { id: "c-1", ts: NOW, cmd: "start", pack: "pp1", sid: "s1" })
    expect(parseCommand(JSON.stringify(cmd), SECRET, NOW)).toEqual({ ok: true, value: cmd })
    expect(parseCommand(JSON.stringify({ ...cmd, cmd: "rm" }), SECRET, NOW).ok).toBe(false)
    expect(parseCommand(JSON.stringify({ ...cmd, pack: "pp2" }), SECRET, NOW).ok).toBe(false)
    expect(parseCommand(JSON.stringify(cmd), SECRET, NOW + 120_000).ok).toBe(false)
    const trim = buildCommand(SECRET, { id: "c-2", ts: NOW, cmd: "trim", n: 0 })
    expect(parseCommand(JSON.stringify(trim), SECRET, NOW).ok).toBe(false)
  })

  test("seen ids refuse a replay and forget after the keep time", () => {
    const seen = new SeenIds(1000)
    expect(seen.accept("a", 0)).toBe(true)
    expect(seen.accept("a", 500)).toBe(false)
    expect(seen.accept("a", 2000)).toBe(true)
  })
})

describe("settings", () => {
  const on = { JACKBOX_CMD_SECRET: "x", JACKBOX_SEAT_SECRET: "y" }

  test("on only with both the command secret and the seat secret", () => {
    expect(jackboxEnabled({})).toBe(false)
    expect(jackboxEnabled({ JACKBOX_CMD_SECRET: "x" })).toBe(false)
    expect(jackboxEnabled({ JACKBOX_SEAT_SECRET: "y" })).toBe(false)
    expect(jackboxEnabled({ JACKBOX_CMD_SECRET: "x", JACKBOX_SEAT_SECRET: "  " })).toBe(false)
    expect(jackboxEnabled(on)).toBe(true)
  })

  test("urls default, and refuse anything but http(s)", () => {
    expect(jackboxUrl({})).toBe("https://jackbox.martin.cam/")
    expect(jackboxStreamUrl({})).toBe("https://stream.martin.cam/")
    expect(jackboxStreamUrl({ JACKBOX_STREAM_URL: "javascript:alert(1)" })).toBe(
      "https://stream.martin.cam/"
    )
    expect(jackboxUrl({ JACKBOX_URL: "http://jackbox.localhost:8080" })).toBe(
      "http://jackbox.localhost:8080/"
    )
  })

  test("the seat exchange is /_jbx/seat on the stream host", () => {
    expect(jackboxSeatExchangeUrl({})).toBe("https://stream.martin.cam/_jbx/seat")
    expect(jackboxSeatExchangeUrl({ JACKBOX_STREAM_URL: "http://stream.localhost:8080/x/" })).toBe(
      "http://stream.localhost:8080/_jbx/seat"
    )
  })

  test("recognises the jackbox host with or without a port", () => {
    expect(isJackboxHost("jackbox.martin.cam", {})).toBe(true)
    expect(isJackboxHost("JACKBOX.martin.cam:443", {})).toBe(true)
    expect(isJackboxHost("martin.cam", {})).toBe(false)
    expect(isJackboxHost("jackbox.martin.cam.evil.test", {})).toBe(false)
    expect(isJackboxHost(null, {})).toBe(false)
  })
})
