import { createHmac, timingSafeEqual } from "node:crypto"

/*
 * The Jackbox hosts' own credentials (docs/jackbox.md, "Sign-in on the Jackbox hosts"). The
 * sign-in cookie is host-only on martin.cam; neither jackbox.martin.cam nor stream.martin.cam
 * ever sees it. Instead:
 *
 * 1. Hand-off. martin.cam/jackbox/go asks `POST /svc/jackbox/handoff` (main sign-in) for a
 *    *hand-off code*: type "handoff", 30 s, single use. The page posts it, in a form body, to
 *    jackbox.martin.cam/svc/jackbox/claim, which burns its id in Redis and sets the *shelf
 *    session*: type "shelf", 12 h, the __Host-jbx-shelf cookie on the shelf host only. Every
 *    /svc/jackbox call is signed in by that cookie alone.
 * 2. Seat. `POST /svc/jackbox/join` on the shelf host, by a seated user, answers with a *ticket*:
 *    type "ticket", 30 s, single use. The shelf POSTs it as the body of a request to
 *    stream.martin.cam/_jbx/seat. The edge passes that one path through to C-Net's authz
 *    listener, which burns its id and answers with a *seat* cookie: type "seat", 3 min, set as
 *    __Host-jbx-seat on the stream host only.
 * 3. On every stream request the edge's forward_auth sends the seat cookie to authz, which
 *    checks it and the live seat, kick list, allowlist and revocations, and answers with a role.
 *
 * Every token carries the main sign-in's session id and issue time, so revoking that sign-in
 * (or every sign-in of the email) ends the shelf session and the seat at their next check.
 *
 * All four are signed with JACKBOX_SEAT_SECRET, a key of their own: not AUTH_SECRET, so a leaked
 * key cannot mint sign-ins to the rest of C-Net, and not JACKBOX_CMD_SECRET, which the Nitro's
 * launch agent holds. The type is inside the signed bytes, so no token passes as another type.
 */

export const SHELF_COOKIE = "__Host-jbx-shelf"
export const SEAT_COOKIE = "__Host-jbx-seat"
export const SEAT_EXCHANGE_PATH = "/jackbox/seat"

export const SEAT_TIMING = {
  /** A hand-off code is spent within a second of being issued; this covers a slow network. */
  handoffMs: 30_000,
  /** The shelf session. Revocation and the allowlist are rechecked on every call anyway. */
  shelfMs: 12 * 60 * 60_000,
  /** A ticket is spent within a second of being issued, too. */
  ticketMs: 30_000,
  /** The seat cookie. The shelf renews it with every seat renewal (20 s). */
  seatMs: 3 * 60_000,
} as const

/** Longer than anything this file issues, so an over-long token is refused outright. */
const MAX_TOKEN_CHARS = 1024

/**
 * The longest display name a hand-off code or shelf session carries, in characters. A Google
 * name can be any length; cut here, a 4-byte character each and the longest email still make a
 * token well under MAX_TOKEN_CHARS, and under the 256 the name check allows.
 */
export const MAX_NAME_CHARS = 64

/**
 * The name a hand-off code is issued with: the account's display name, or the email's local
 * part without one, with control characters taken out and cut to MAX_NAME_CHARS characters
 * (whole code points, so a character is never split). Without this a long name made a code
 * that never verified.
 */
export function shelfDisplayName(name: string | null | undefined, email: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it removes
  const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, "").trim()
  const chosen = clean(name ?? "") || clean(email.split("@")[0]) || "someone"
  return Array.from(chosen).slice(0, MAX_NAME_CHARS).join("")
}

export type SeatRole = "controller" | "viewer"
export type ShelfTokenType = "handoff" | "shelf"
export type SeatTokenType = "ticket" | "seat"
type TokenType = ShelfTokenType | SeatTokenType

/** What every token says about the sign-in it came from. */
type SignInClaims = {
  email: string
  /** The main sign-in's session id and issue time, so a revoked sign-in ends this too. */
  asid: string | null
  aiat: number | null
  /** Expiry, ms since the epoch. */
  exp: number
  /** A random id; a hand-off code's and a ticket's are burnt when spent, so neither works twice. */
  jti: string
}

export type ShelfClaims = SignInClaims & {
  typ: ShelfTokenType
  /** The display name the shelf shows as a game's owner. */
  name: string
}

export type SeatClaims = SignInClaims & {
  typ: SeatTokenType
  /** The Jackbox session (the lock's sid) the seat is for. A new Start voids it. */
  gsid: string
  role: SeatRole
}

const b64url = (data: string | Buffer) => Buffer.from(data).toString("base64url")

function mac(secret: string, typ: TokenType, payload: string): string {
  return createHmac("sha256", secret).update(`jbx-seat-v1.${typ}.${payload}`).digest("base64url")
}

function sameString(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function signSeatToken(secret: string, claims: SeatClaims | ShelfClaims): string {
  const payload = b64url(JSON.stringify(claims))
  return `${payload}.${mac(secret, claims.typ, payload)}`
}

const LIFE: Record<TokenType, number> = {
  handoff: SEAT_TIMING.handoffMs,
  shelf: SEAT_TIMING.shelfMs,
  ticket: SEAT_TIMING.ticketMs,
  seat: SEAT_TIMING.seatMs,
}

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length < 256

function signInShaped(v: Record<string, unknown>, typ: TokenType): boolean {
  return (
    v.typ === typ &&
    isStr(v.email) &&
    (v.asid === null || isStr(v.asid)) &&
    (v.aiat === null || (typeof v.aiat === "number" && Number.isFinite(v.aiat))) &&
    typeof v.exp === "number" &&
    Number.isFinite(v.exp) &&
    isStr(v.jti)
  )
}

/** The signed, unexpired claims of a token of type `typ`, or null. */
function open(
  secret: string,
  token: string | null | undefined,
  typ: TokenType,
  now: number
): Record<string, unknown> | null {
  if (!token || token.length > MAX_TOKEN_CHARS) return null
  const dot = token.indexOf(".")
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null
  const payload = token.slice(0, dot)
  if (!sameString(token.slice(dot + 1), mac(secret, typ, payload))) return null
  let claims: unknown
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
  } catch {
    return null
  }
  if (!claims || typeof claims !== "object" || Array.isArray(claims)) return null
  const c = claims as Record<string, unknown>
  if (!signInShaped(c, typ)) return null
  const exp = c.exp as number
  // Never longer than its type is given, so a token cannot outlive its kind's rules.
  if (exp <= now || exp - now > LIFE[typ]) return null
  return c
}

/**
 * The claims of a ticket or seat token, or null if it is malformed, not signed with `secret`, of
 * another type, expired, or claims a life longer than its type is ever given.
 */
export function verifySeatToken(
  secret: string,
  token: string | null | undefined,
  typ: SeatTokenType,
  now: number
): SeatClaims | null {
  const c = open(secret, token, typ, now)
  if (!c || !isStr(c.gsid) || (c.role !== "controller" && c.role !== "viewer")) return null
  return c as SeatClaims
}

/** As verifySeatToken, for a hand-off code or a shelf session. */
export function verifyShelfToken(
  secret: string,
  token: string | null | undefined,
  typ: ShelfTokenType,
  now: number
): ShelfClaims | null {
  const c = open(secret, token, typ, now)
  if (!c || typeof c.name !== "string" || c.name.length > 256) return null
  return c as ShelfClaims
}

/** The `Set-Cookie` value for a seat cookie on the stream host. */
export function seatCookieHeader(value: string): string {
  // __Host-: Secure, Path=/, no Domain, so it stays on the stream host. Strict is enough: the
  // stream host and the shelf (jackbox.martin.cam) are the same site, so the iframe's page, its
  // assets and its WebSocket all count as same-site requests and carry it.
  return `${SEAT_COOKIE}=${value}; Path=/; Max-Age=${SEAT_TIMING.seatMs / 1000}; Secure; HttpOnly; SameSite=Strict`
}

/** The `Set-Cookie` value for the shelf session on the shelf host. */
export function shelfCookieHeader(value: string): string {
  // __Host-, so only the shelf host has it. Lax, not Strict: a link to the shelf from another
  // site (a chat) should open it signed in rather than bounce through the hand-off. Writes are
  // guarded by the API's origin gate, as the main site's are.
  return `${SHELF_COOKIE}=${value}; Path=/; Max-Age=${SEAT_TIMING.shelfMs / 1000}; Secure; HttpOnly; SameSite=Lax`
}
