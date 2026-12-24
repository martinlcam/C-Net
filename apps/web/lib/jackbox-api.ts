const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"

/* The shelf's calls to /svc/jackbox (apps/api src/controllers/jackbox.controller.ts). */

export type ShelfState =
  | "idle"
  | "starting"
  | "running"
  | "stopping"
  | "resetting"
  | "error"
  | "offline"

export type JackboxStatus = {
  state: ShelfState
  pack: string | null
  owner: string | null
  youAreOwner: boolean
  seated: boolean
  seatsUsed: number
  cap: number
  canStart: boolean
  canStop: boolean
  canModerate: boolean
  seatHolders?: string[]
  kicked?: string[]
  error: string | null
  packs: string[]
}

export class JackboxApiError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message)
  }
}

/** 429: a per-user rate limit. The shelf retries on its next tick rather than showing it. */
export const isRateLimited = (error: unknown): boolean =>
  error instanceof JackboxApiError && error.status === 429

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}/jackbox${path}`, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string } | null
    throw new JackboxApiError(data?.message ?? `Request failed (${res.status})`, res.status)
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
}

export const jackboxApi = {
  status: () => call<JackboxStatus>("GET", "/status"),
  start: (pack: string) => call<JackboxStatus>("POST", "/start", { pack }),
  stop: () => call<JackboxStatus>("POST", "/stop", {}),
  restart: () => call<JackboxStatus>("POST", "/restart", {}),
  /** Takes or keeps a seat; the ticket is spent at the stream host (exchangeSeat) for its cookie. */
  join: () => call<{ seated: true; refreshMs: number; ticket: string }>("POST", "/join", {}),
  /** On martin.cam, signed in there: a one-time code for the shelf host (jackbox/go). */
  handoff: () => call<{ code: string }>("POST", "/handoff", {}),
  kick: (email: string) => call<void>("POST", "/kick", { email }),
  unkick: (email: string) => call<void>("POST", "/unkick", { email }),
  recheck: () => call<void>("POST", "/recheck", {}),
  /** On pagehide: keepalive, so it is still sent as the page goes away. */
  leave: () => {
    fetch(`${API_BASE}/jackbox/leave`, {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => {})
  },
}

/*
 * Spend a seat ticket at the stream host, which answers with its own short seat cookie: the
 * stream host never sees a sign-in cookie. The ticket goes in a text/plain body, a CORS
 * request that needs no preflight, so it is never in a URL, a log line or a Referer. The ticket
 * is single-use and lives 30 s. Resolves true when the cookie was set (204).
 */
export async function exchangeSeat(seatUrl: string, ticket: string): Promise<boolean> {
  try {
    const res = await fetch(seatUrl, {
      method: "POST",
      mode: "cors",
      credentials: "include",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "text/plain" },
      body: ticket,
    })
    return res.status === 204
  } catch {
    return false
  }
}
