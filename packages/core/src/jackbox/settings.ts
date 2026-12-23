import { sessionCookieDomain } from "../access/session-cookie"

/*
 * The Jackbox shelf's switches, read the same way by the web app and the API. The feature is on
 * only when both JACKBOX_CMD_SECRET and AUTH_COOKIE_DOMAIN are set; until then the jackbox host
 * is not routed, /jackbox and /jackbox/go are 404s, and the API's /jackbox routes are too.
 */

type Env = Record<string, string | undefined>

export const DEFAULT_JACKBOX_URL = "https://jackbox.martin.cam/"
export const DEFAULT_JACKBOX_STREAM_URL = "https://stream.martin.cam/"

export function jackboxEnabled(env: Env = process.env): boolean {
  return !!env.JACKBOX_CMD_SECRET?.trim() && sessionCookieDomain(env) !== undefined
}

function httpUrl(raw: string | undefined, fallback: string): string {
  try {
    const url = new URL(raw?.trim() || fallback)
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : fallback
  } catch {
    return fallback
  }
}

/** Where the shelf lives (JACKBOX_URL): /jackbox/go sends people here after sign-in. */
export function jackboxUrl(env: Env = process.env): string {
  return httpUrl(env.JACKBOX_URL, DEFAULT_JACKBOX_URL)
}

/** The stream host the shelf frames (JACKBOX_STREAM_URL); plan decision D1. */
export function jackboxStreamUrl(env: Env = process.env): string {
  return httpUrl(env.JACKBOX_STREAM_URL, DEFAULT_JACKBOX_STREAM_URL)
}

/** True for a Host header naming the shelf's host (any port), so the proxy can route it. */
export function isJackboxHost(host: string | null | undefined, env: Env = process.env): boolean {
  if (!host) return false
  const want = new URL(jackboxUrl(env)).hostname
  return host.toLowerCase().replace(/:\d+$/, "") === want
}
