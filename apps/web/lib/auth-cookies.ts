import { HOST_SESSION_COOKIE, hostSessionCookie } from "@cnet/core/access/session-cookie"
import type { NextAuthConfig } from "next-auth"

type Env = Record<string, string | undefined>

/*
 * Outside development every cookie next-auth sets during sign-in is __Host-: Secure, Path=/ and
 * no Domain, so it is sent to martin.cam only and no sibling *.martin.cam host can plant one
 * (docs/sessions.md, "The cookie"). @auth/core 0.41 gives only the CSRF token a __Host- name on
 * its own; the session, PKCE verifier, state, nonce and callback URL are __Secure-, which a
 * sibling host may set on Domain=martin.cam. A planted PKCE verifier, state or nonce could tie
 * a victim's Google sign-in to the planter's flow; a planted callback URL picks where the
 * victim lands. Each keeps the options @auth/core gives it (lib/utils/cookie.js,
 * defaultCookies(true)); only the names change. Unlisted, the CSRF token keeps its own
 * __Host-authjs.csrf-token, and the WebAuthn challenge is unused (no passkey provider).
 *
 * In development (plain http) next-auth keeps its own names, which __Host- would not allow.
 */

const LAX = { httpOnly: true, sameSite: "lax", path: "/", secure: true } as const
/** @auth/core's life for the PKCE verifier and state cookies (seconds). */
const CHECK_MAX_AGE = 15 * 60

export const AUTH_COOKIE_NAMES = {
  sessionToken: HOST_SESSION_COOKIE,
  pkceCodeVerifier: "__Host-authjs.pkce.code_verifier",
  state: "__Host-authjs.state",
  nonce: "__Host-authjs.nonce",
  callbackUrl: "__Host-authjs.callback-url",
} as const

export function authCookies(env: Env = process.env): NextAuthConfig["cookies"] {
  if (!hostSessionCookie(env)) return undefined
  return {
    sessionToken: { name: AUTH_COOKIE_NAMES.sessionToken, options: { ...LAX } },
    pkceCodeVerifier: {
      name: AUTH_COOKIE_NAMES.pkceCodeVerifier,
      options: { ...LAX, maxAge: CHECK_MAX_AGE },
    },
    state: { name: AUTH_COOKIE_NAMES.state, options: { ...LAX, maxAge: CHECK_MAX_AGE } },
    nonce: { name: AUTH_COOKIE_NAMES.nonce, options: { ...LAX } },
    callbackUrl: { name: AUTH_COOKIE_NAMES.callbackUrl, options: { ...LAX } },
  }
}
