/*
 * The address a C-Net service listens on. On the box, Caddy on 127.0.0.1 is the only caller of
 * the web app (3001), the API (4000) and realtime (4002), so they listen on loopback and the LAN
 * cannot reach them past Caddy's frame policy and /svc routing (plan 5.6). The host-resident
 * agents (neural-bridge, cnet-bayd, host-publish) talk to Redis, never to these ports.
 *
 * `NODE_ENV=development` (the dev scripts) keeps the runtime's default of every interface, so a
 * phone on the LAN can still reach a dev server. Anything else, production or unset, is loopback
 * unless the service's own variable names an address.
 */

type Env = Record<string, string | undefined>

export const LOOPBACK = "127.0.0.1"

/**
 * The host for a listener, from `variable` (e.g. API_HOST), else loopback outside development.
 * Undefined means the runtime's default: every interface.
 */
export function listenHost(variable: string, env: Env = process.env): string | undefined {
  const set = env[variable]?.trim()
  if (set) return set
  return env.NODE_ENV === "development" ? undefined : LOOPBACK
}
