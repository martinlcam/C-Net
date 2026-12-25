import { describe, expect, it } from "bun:test"
import {
  allowedPageOrigins,
  DEFAULT_PAGE_ORIGINS,
  decideOrigin,
  type RequestFacts,
  wsOriginAllowed,
} from "./origin-gate"

const PROD = { NODE_ENV: "production" }
const DEV = { NODE_ENV: "development" }
const allowed = allowedPageOrigins(PROD)
const decide = (facts: RequestFacts, env: Record<string, string> = PROD) =>
  decideOrigin(facts, allowedPageOrigins(env), env).allow

describe("allowedPageOrigins", () => {
  it("defaults to C-Net's own hostnames, and no dev origins in production", () => {
    expect([...allowed].sort()).toEqual([...DEFAULT_PAGE_ORIGINS].sort())
    expect(allowed.has("http://localhost:3001")).toBe(false)
    expect(allowed.has("https://stream.martin.cam")).toBe(false)
  })
  it("takes ALLOWED_PAGE_ORIGINS instead of the defaults, ignoring spaces and trailing slashes", () => {
    const set = allowedPageOrigins({
      ALLOWED_PAGE_ORIGINS: " https://a.example/ ,https://b.example",
    })
    expect([...set].sort()).toEqual(["https://a.example", "https://b.example"])
  })
  it("trims any number of trailing slashes, in linear time", () => {
    const set = allowedPageOrigins({
      ALLOWED_PAGE_ORIGINS: "https://a.example///,https://b.example",
    })
    expect([...set].sort()).toEqual(["https://a.example", "https://b.example"])
    // A long run of slashes not at the end took seconds with the old /\/+$/ (quadratic).
    const long = `https://c.example${"/".repeat(100_000)}x`
    const started = performance.now()
    expect(allowedPageOrigins({ ALLOWED_PAGE_ORIGINS: long }).has(long)).toBe(true)
    expect(performance.now() - started).toBeLessThan(200)
  })
  it("always adds CORS_ORIGIN, and the dev server in development", () => {
    expect(
      allowedPageOrigins({ CORS_ORIGIN: "https://cors.example" }).has("https://cors.example")
    ).toBe(true)
    expect(allowedPageOrigins(DEV).has("http://localhost:3001")).toBe(true)
  })
})

describe("decideOrigin", () => {
  it("runs same-origin requests of every method, with or without an Origin", () => {
    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
      expect(decide({ method, secFetchSite: "same-origin", origin: "https://martin.cam" })).toBe(
        true
      )
      expect(decide({ method, secFetchSite: "same-origin" })).toBe(true)
    }
  })
  it("runs what the person typed or bookmarked", () => {
    expect(decide({ method: "GET", secFetchSite: "none" })).toBe(true)
  })
  it("runs same-site and cross-site requests from C-Net's own pages", () => {
    for (const origin of DEFAULT_PAGE_ORIGINS) {
      expect(decide({ method: "POST", secFetchSite: "same-site", origin })).toBe(true)
      expect(decide({ method: "GET", secFetchSite: "cross-site", origin })).toBe(true)
    }
  })
  it("refuses another martin.cam host, reads included", () => {
    const origin = "https://stream.martin.cam"
    for (const method of ["GET", "HEAD", "OPTIONS", "POST", "DELETE"]) {
      expect(decide({ method, secFetchSite: "same-site", origin })).toBe(false)
    }
  })
  it("refuses a foreign site, and a sandboxed frame's null origin", () => {
    expect(
      decide({ method: "POST", secFetchSite: "cross-site", origin: "https://evil.example" })
    ).toBe(false)
    expect(
      decide({ method: "GET", secFetchSite: "cross-site", origin: "https://evil.example" })
    ).toBe(false)
    expect(decide({ method: "POST", secFetchSite: "cross-site", origin: "null" })).toBe(false)
    expect(decide({ method: "GET", secFetchSite: "same-site" })).toBe(false)
  })
  it("lets a link from elsewhere open a /svc URL at the top level, but not in a frame", () => {
    const link = { method: "GET", secFetchSite: "cross-site", secFetchMode: "navigate" }
    expect(decide({ ...link, secFetchDest: "document" })).toBe(true)
    expect(decide({ ...link, secFetchDest: "iframe" })).toBe(false)
    expect(decide({ ...link, method: "POST", secFetchDest: "document" })).toBe(false)
  })
  it("refuses a Sec-Fetch-Site value it does not know", () => {
    expect(decide({ method: "GET", secFetchSite: "elsewhere" })).toBe(false)
  })
  it("runs server-to-server callers that send no browser headers", () => {
    for (const method of ["GET", "POST", "PUT", "DELETE"]) expect(decide({ method })).toBe(true)
  })
  it("refuses a write with no Sec-Fetch-Site that names a foreign Origin, but not a read", () => {
    expect(decide({ method: "POST", origin: "https://evil.example" })).toBe(false)
    expect(decide({ method: "DELETE", origin: "https://stream.martin.cam" })).toBe(false)
    expect(decide({ method: "GET", origin: "https://evil.example" })).toBe(true)
    expect(decide({ method: "POST", origin: "https://martin.cam" })).toBe(true)
  })
  it("lets the dev server and its LAN address through in development only", () => {
    const lan = { method: "POST", secFetchSite: "same-site", origin: "http://192.168.1.50:3001" }
    expect(decide(lan, DEV)).toBe(true)
    expect(decide(lan, PROD)).toBe(false)
    const local = { method: "POST", secFetchSite: "same-site", origin: "http://localhost:3001" }
    expect(decide(local, DEV)).toBe(true)
    expect(decide(local, PROD)).toBe(false)
  })
})

describe("wsOriginAllowed", () => {
  it("accepts C-Net's pages and clients that send no Origin; refuses the rest", () => {
    expect(wsOriginAllowed("https://martin.cam", allowed, PROD)).toBe(true)
    expect(wsOriginAllowed(undefined, allowed, PROD)).toBe(true)
    expect(wsOriginAllowed("https://stream.martin.cam", allowed, PROD)).toBe(false)
    expect(wsOriginAllowed("null", allowed, PROD)).toBe(false)
    expect(wsOriginAllowed("http://localhost:3001", allowed, PROD)).toBe(false)
  })
})
