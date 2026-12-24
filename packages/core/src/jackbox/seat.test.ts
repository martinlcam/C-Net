import { describe, expect, test } from "bun:test"
import {
  MAX_NAME_CHARS,
  SEAT_TIMING,
  type SeatClaims,
  type ShelfClaims,
  seatCookieHeader,
  shelfCookieHeader,
  shelfDisplayName,
  signSeatToken,
  verifySeatToken,
  verifyShelfToken,
} from "./seat"

const SECRET = "seat-secret-for-tests"
const NOW = 1_800_000_000_000

const seat = (over: Partial<SeatClaims> = {}): SeatClaims => ({
  typ: "ticket",
  gsid: "game-1",
  email: "a@example.com",
  role: "viewer",
  asid: "sid-1",
  aiat: 1_799_000_000,
  exp: NOW + SEAT_TIMING.ticketMs,
  jti: "j-1",
  ...over,
})

const shelf = (over: Partial<ShelfClaims> = {}): ShelfClaims => ({
  typ: "handoff",
  email: "a@example.com",
  name: "A",
  asid: "sid-1",
  aiat: 1_799_000_000,
  exp: NOW + SEAT_TIMING.handoffMs,
  jti: "h-1",
  ...over,
})

describe("seat tokens", () => {
  test("a ticket verifies as a ticket, with its claims", () => {
    const token = signSeatToken(SECRET, seat())
    expect(verifySeatToken(SECRET, token, "ticket", NOW)).toEqual(seat())
  })

  test("a token never passes as another type", () => {
    const ticket = signSeatToken(SECRET, seat())
    expect(verifySeatToken(SECRET, ticket, "seat", NOW)).toBeNull()
    const cookie = signSeatToken(SECRET, seat({ typ: "seat", exp: NOW + 60_000 }))
    expect(verifySeatToken(SECRET, cookie, "ticket", NOW)).toBeNull()
    const code = signSeatToken(SECRET, shelf())
    expect(verifyShelfToken(SECRET, code, "shelf", NOW)).toBeNull()
    expect(verifySeatToken(SECRET, code, "ticket", NOW)).toBeNull()
    const session = signSeatToken(SECRET, shelf({ typ: "shelf", exp: NOW + 60_000 }))
    expect(verifyShelfToken(SECRET, session, "handoff", NOW)).toBeNull()
    expect(verifySeatToken(SECRET, session, "seat", NOW)).toBeNull()
  })

  test("expired, or claiming a longer life than its type, is refused", () => {
    const token = signSeatToken(SECRET, seat())
    expect(verifySeatToken(SECRET, token, "ticket", NOW + SEAT_TIMING.ticketMs)).toBeNull()
    const long = signSeatToken(SECRET, seat({ exp: NOW + SEAT_TIMING.ticketMs + 1 }))
    expect(verifySeatToken(SECRET, long, "ticket", NOW)).toBeNull()
    const longSeat = signSeatToken(SECRET, seat({ typ: "seat", exp: NOW + SEAT_TIMING.seatMs + 1 }))
    expect(verifySeatToken(SECRET, longSeat, "seat", NOW)).toBeNull()
    const longShelf = signSeatToken(
      SECRET,
      shelf({ typ: "shelf", exp: NOW + SEAT_TIMING.shelfMs + 1 })
    )
    expect(verifyShelfToken(SECRET, longShelf, "shelf", NOW)).toBeNull()
  })

  test("another key, a changed payload or a mangled token is refused", () => {
    const token = signSeatToken(SECRET, seat())
    expect(verifySeatToken("other", token, "ticket", NOW)).toBeNull()
    const [, mac] = token.split(".")
    const forged = Buffer.from(JSON.stringify(seat({ role: "controller" }))).toString("base64url")
    expect(verifySeatToken(SECRET, `${forged}.${mac}`, "ticket", NOW)).toBeNull()
    expect(verifySeatToken(SECRET, `${token}.x`, "ticket", NOW)).toBeNull()
    expect(verifySeatToken(SECRET, "", "ticket", NOW)).toBeNull()
    expect(verifySeatToken(SECRET, null, "ticket", NOW)).toBeNull()
    expect(verifySeatToken(SECRET, "x".repeat(2000), "ticket", NOW)).toBeNull()
  })

  test("a token missing a field is refused even when signed", () => {
    const { gsid: _g, ...noGame } = seat()
    const token = signSeatToken(SECRET, noGame as SeatClaims)
    expect(verifySeatToken(SECRET, token, "ticket", NOW)).toBeNull()
    const badRole = signSeatToken(SECRET, seat({ role: "admin" as "viewer" }))
    expect(verifySeatToken(SECRET, badRole, "ticket", NOW)).toBeNull()
  })

  test("the cookies are host-only, Secure and HttpOnly", () => {
    const s = seatCookieHeader("v")
    expect(s).toStartWith("__Host-jbx-seat=v; Path=/;")
    expect(s).toContain("Secure; HttpOnly; SameSite=Strict")
    expect(s).toContain(`Max-Age=${SEAT_TIMING.seatMs / 1000}`)
    expect(s).not.toContain("Domain")
    const h = shelfCookieHeader("v")
    expect(h).toStartWith("__Host-jbx-shelf=v; Path=/;")
    expect(h).toContain("Secure; HttpOnly; SameSite=Lax")
    expect(h).not.toContain("Domain")
  })
})

describe("shelfDisplayName", () => {
  test("a long Google name is cut, and the code made with it still verifies", () => {
    const email = `${"e".repeat(240)}@example.com`
    for (const long of ["A".repeat(1000), "😀".repeat(300), "\u0007x".repeat(400)]) {
      const name = shelfDisplayName(long, email)
      expect(Array.from(name).length).toBeLessThanOrEqual(MAX_NAME_CHARS)
      const code = signSeatToken(SECRET, shelf({ email, name, asid: crypto.randomUUID() }))
      expect(verifyShelfToken(SECRET, code, "handoff", NOW)?.name).toBe(name)
    }
  })

  test("never splits a character, and falls back to the email's local part", () => {
    expect(shelfDisplayName("😀".repeat(100), "a@x.test")).toBe("😀".repeat(MAX_NAME_CHARS))
    expect(shelfDisplayName("  Ann  ", "a@x.test")).toBe("Ann")
    expect(shelfDisplayName("", "ann@x.test")).toBe("ann")
    expect(shelfDisplayName(null, "ann@x.test")).toBe("ann")
    expect(shelfDisplayName("\u0000", "ann@x.test")).toBe("ann")
  })
})
