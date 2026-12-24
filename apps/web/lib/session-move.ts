import {
  cookieValues,
  HOST_SESSION_COOKIE,
  hostSessionCookie,
  NEXTAUTH_SECURE_SESSION_COOKIE,
  SHARED_SESSION_COOKIE,
} from "@cnet/core/access/session-cookie"
import type { NextResponse } from "next/server"

/*
 * Moving a sign-in from an older cookie into __Host-cnet.session-token, so the change to a
 * host-only cookie signs nobody out (docs/sessions.md, "The cookie"), until SESSION_MOVE_ENDS.
 *
 * The older cookies are __Secure-cnet.session-token on Domain=.martin.cam (the Jackbox shelf's,
 * which every *.martin.cam host was sent) and next-auth's own __Secure-authjs.session-token.
 *
 * A sibling host can still set the old wide name on Domain=martin.cam, and can push the real
 * __Host- cookie out of the jar by filling it, so a move can turn a planted cookie into the one
 * that cannot be planted. It is narrowed as far as it soundly goes, and then it ends:
 *
 * - only on the site's own host, outside development, and only before SESSION_MOVE_ENDS;
 * - never when the request carries any __Host- session cookie;
 * - only a token that verifies with AUTH_SECRET, has not expired, is for an allowlisted email
 *   and is not revoked (app/api/session-move, lib/session-move-check.ts). The proxy holds no
 *   keys and no database, so it sends a GET that wants a move to that route, which checks,
 *   sets the new cookie if the token passes, expires the old ones whatever happens, and sends
 *   the browser back.
 *
 * What is left until the end date, and accepted: a page on a sibling host that holds a valid
 * token of someone on the allowlist can plant it as the old cookie, push out the victim's
 * __Host- cookie, and have the victim signed in as that person on martin.cam.
 *
 * From SESSION_MOVE_ENDS on, nothing is copied: the old names are only expired. Sessions live
 * 30 days from their last refresh, and the last old cookie was refreshed before the cutover, so
 * none is valid by then. This file can then shrink to the expiry.
 */

type Env = Record<string, string | undefined>

/** 2027-01-31 00:00 UTC: from here on the old cookies are only expired, never copied. */
export const SESSION_MOVE_ENDS_MS = Date.UTC(2027, 0, 31)

/** The route that checks and moves an old sign-in (app/api/session-move/route.ts). */
export const SESSION_MOVE_PATH = "/api/session-move"

/** An old cookie to expire, with the Domain it was set on (none: host-only). */
export type ExpiredCookie = { name: string; domain?: string }

/** The old names, in the order a move takes them. */
export const OLD_SESSION_COOKIES: { name: string; shared: boolean }[] = [
  { name: SHARED_SESSION_COOKIE, shared: true },
  { name: NEXTAUTH_SECURE_SESSION_COOKIE, shared: false },
]

export const movingAllowed = (nowMs: number): boolean => nowMs < SESSION_MOVE_ENDS_MS

/** The names in a raw Cookie header, once each. */
function cookieNames(header: string): Set<string> {
  const names = new Set<string>()
  for (const part of header.split(";")) {
    const eq = part.indexOf("=")
    if (eq > 0) names.add(part.slice(0, eq).trim())
  }
  return names
}

/** `name` itself, or one of the chunks Auth.js splits a long value into (name.0, name.1, ...). */
const isNameOrChunk = (name: string, base: string) =>
  name === base || (name.startsWith(`${base}.`) && /^\d+$/.test(name.slice(base.length + 1)))

/** The site's hostname when `host` is it, outside development; else null. */
function siteHostFor(host: string | null, siteUrl: string, env: Env): string | null {
  if (!host || !hostSessionCookie(env)) return null
  let siteHost: string
  try {
    siteHost = new URL(siteUrl).hostname.toLowerCase()
  } catch {
    return null
  }
  return host.toLowerCase().replace(/:\d+$/, "") === siteHost ? siteHost : null
}

/**
 * The old sign-in cookies this request carries, to be expired; empty for none, on any host but
 * the site's own, and in development. Chunks are expired too.
 */
export function oldSessionCookies(
  cookieHeader: string | null,
  host: string | null,
  siteUrl: string,
  env: Env = process.env
): ExpiredCookie[] {
  const siteHost = siteHostFor(host, siteUrl, env)
  if (!cookieHeader || !siteHost) return []
  const names = cookieNames(cookieHeader)
  const expire: ExpiredCookie[] = []
  for (const old of OLD_SESSION_COOKIES) {
    for (const name of names) {
      if (!isNameOrChunk(name, old.name)) continue
      expire.push(old.shared ? { name, domain: siteHost } : { name })
    }
  }
  return expire
}

/** Whether the request carries a __Host- session cookie, whole or in chunks, empty or not. */
export function hasHostSession(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false
  for (const name of cookieNames(cookieHeader)) {
    if (isNameOrChunk(name, HOST_SESSION_COOKIE)) return true
  }
  return false
}

/**
 * Whether this request is one a move may be tried for: before the end date, on the site's own
 * host, with no __Host- session cookie and exactly one value of some old name. Anything else
 * only has its old cookies expired.
 */
export function wantsMove(
  cookieHeader: string | null,
  host: string | null,
  siteUrl: string,
  nowMs: number,
  env: Env = process.env
): boolean {
  if (!movingAllowed(nowMs) || !cookieHeader || hasHostSession(cookieHeader)) return false
  if (!siteHostFor(host, siteUrl, env)) return false
  return OLD_SESSION_COOKIES.some(
    (o) => cookieValues(cookieHeader, o.name).filter(Boolean).length === 1
  )
}

/** A same-site path to go back to after the move: "/" unless `next` is a plain local path. */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/"
  return next
}

/** Expire the old sign-in cookies on an answer. */
export function expireOldCookies<T extends NextResponse>(res: T, old: ExpiredCookie[]): T {
  for (const cookie of old) {
    res.cookies.set(cookie.name, "", {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      ...(cookie.domain ? { domain: cookie.domain } : {}),
    })
  }
  return res
}
