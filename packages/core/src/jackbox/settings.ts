/*
 * The Jackbox shelf's switches, read the same way by the web app and the API. The feature is on
 * only when both JACKBOX_CMD_SECRET and JACKBOX_SEAT_SECRET are set; until then the jackbox host
 * is not routed, /jackbox and /jackbox/go are 404s, and the API's /jackbox routes and its authz
 * listener are off.
 *
 * Every sign-in cookie is host-only. The shelf host gets its own shelf session from a one-time
 * hand-off on the main site, and the stream host its own short seat cookie (./seat.ts).
 */

type Env = Record<string, string | undefined>

export const DEFAULT_JACKBOX_URL = "https://jackbox.martin.cam/"
export const DEFAULT_JACKBOX_STREAM_URL = "https://stream.martin.cam/"

export function jackboxEnabled(env: Env = process.env): boolean {
  return !!env.JACKBOX_CMD_SECRET?.trim() && !!env.JACKBOX_SEAT_SECRET?.trim()
}

function httpUrl(raw: string | undefined, fallback: string): string {
  try {
    const url = new URL(raw?.trim() || fallback)
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : fallback
  } catch {
    return fallback
  }
}

/** Where the shelf lives (JACKBOX_URL): the hand-off on the main site sends people here. */
export function jackboxUrl(env: Env = process.env): string {
  return httpUrl(env.JACKBOX_URL, DEFAULT_JACKBOX_URL)
}

/** The stream host the shelf frames (JACKBOX_STREAM_URL); plan decision D1. */
export function jackboxStreamUrl(env: Env = process.env): string {
  return httpUrl(env.JACKBOX_STREAM_URL, DEFAULT_JACKBOX_STREAM_URL)
}

/** Where the shelf posts a seat ticket on the stream host, for the edge to hand to C-Net. */
export function jackboxSeatExchangeUrl(env: Env = process.env): string {
  return new URL("/_jbx/seat", jackboxStreamUrl(env)).toString()
}

/** True for a Host header naming the shelf's host (any port), so the proxy can route it. */
export function isJackboxHost(host: string | null | undefined, env: Env = process.env): boolean {
  if (!host) return false
  const want = new URL(jackboxUrl(env)).hostname
  return host.toLowerCase().replace(/:\d+$/, "") === want
}
