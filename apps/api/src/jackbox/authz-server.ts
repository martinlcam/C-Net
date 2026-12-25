import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { SEAT_EXCHANGE_PATH, seatCookieHeader } from "@cnet/core/jackbox/seat"
import { rateCounter } from "../middleware/rate-limit.middleware"
import type { JackboxService } from "./service"

/*
 * The edge's two ways in (plan 5.3, docs/jackbox.md), on their own loopback listener, reached
 * only through CT 110 Caddy's :8443 site, never through /svc:
 *
 * - GET /jackbox/authz, the edge's forward_auth target: 204 with X-Jbx-Role, or a static
 *   refusal. It never redirects and never sets a cookie: a refusal shows inside the shelf's
 *   frame, and must not send anyone to Google from there.
 * - POST /jackbox/seat, which the edge passes through from stream.martin.cam/_jbx/seat: the
 *   shelf posts a one-time ticket, and gets the stream host's seat cookie back. This is the one
 *   response the edge lets a Set-Cookie through on.
 */

const REFUSED = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Not seated</title>
<style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#111;color:#eee;
font:16px system-ui,sans-serif}</style></head><body><p>Not seated. Use the shelf.</p></body></html>`

const BASE_HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }

/** A ticket is under 1 kB (MAX_TOKEN_CHARS in seat.ts); anything longer is not one. */
const MAX_TICKET_BYTES = 2048

/**
 * How many seat exchanges are let through a minute. A seated tab spends one ticket on load and
 * one every 20 s, so 3 or 4 a minute per tab, and the cap is a handful of seats. Per address
 * (Cloudflare's CF-Connecting-IP, which the edge passes on; the socket's is always CT 110's
 * Caddy), and for everyone together, so a client that varies the header still cannot make the
 * exchange verify and burn tickets in Redis without end.
 */
export const EXCHANGE_LIMITS = { perAddress: 30, total: 300, windowMs: 60_000 }

export function createAuthzServer(
  service: JackboxService,
  limits: typeof EXCHANGE_LIMITS = EXCHANGE_LIMITS
): Server {
  const perAddress = rateCounter(limits.perAddress, limits.windowMs)
  const total = rateCounter(limits.total, limits.windowMs)
  const limited = (req: IncomingMessage): number | null => {
    const address = req.headers["cf-connecting-ip"] ?? req.socket.remoteAddress ?? ""
    const mine = perAddress(String(address))
    if (!mine.ok) return mine.retryMs
    const all = total("all")
    return all.ok ? null : all.retryMs
  }
  return createServer((req, res) => {
    const path = (req.url ?? "").split("?")[0]
    if (req.method === "GET" && path === "/jackbox/authz") {
      authz(service, req, res)
      return
    }
    if (req.method === "POST" && path === SEAT_EXCHANGE_PATH) {
      exchange(service, req, res, limited(req))
      return
    }
    res.writeHead(404, BASE_HEADERS).end()
  })
}

function authz(service: JackboxService, req: IncomingMessage, res: ServerResponse): void {
  service
    .authorize(req.headers.cookie)
    .then((result) => {
      if (result.status === 204) {
        res.writeHead(204, { ...BASE_HEADERS, "X-Jbx-Role": result.role }).end()
        return
      }
      res
        .writeHead(result.status, { ...BASE_HEADERS, "Content-Type": "text/html; charset=utf-8" })
        .end(REFUSED)
    })
    .catch((error: Error) => {
      // Fail closed: Redis down means nobody new gets in, and open streams carry on.
      console.error("[jackbox] authz failed:", error.message)
      res
        .writeHead(503, { ...BASE_HEADERS, "Content-Type": "text/html; charset=utf-8" })
        .end(REFUSED)
    })
}

/**
 * The body as text, or null past the size limit. A Content-Length over it is refused before a
 * byte is read; a body sent without one (chunked) is cut off as soon as it passes the limit.
 */
function readBody(req: IncomingMessage): Promise<string | null> {
  const declared = Number(req.headers["content-length"] ?? 0)
  if (!Number.isFinite(declared) || declared > MAX_TICKET_BYTES) return Promise.resolve(null)
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on("data", (chunk: Buffer) => {
      size += chunk.length
      if (size <= MAX_TICKET_BYTES) {
        chunks.push(chunk)
        return
      }
      req.pause()
      resolve(null)
    })
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")))
    req.on("error", reject)
  })
}

/**
 * The shelf's fetch is cross-origin (jackbox.martin.cam to stream.martin.cam) with credentials, so the
 * answer names the shelf's origin for CORS, letting the shelf see whether it worked. A request
 * from any other origin gets no CORS headers, and no cookie. `allowed` is the configured origin
 * the request's matched exactly (JackboxService.allowedShelfOrigin), never the request's header.
 */
function corsHeaders(allowed: string | null): Record<string, string> {
  if (!allowed) return { Vary: "Origin" }
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin",
  }
}

/** Refuse without reading the rest of the body, and close the connection behind the answer. */
function refuseUnread(
  res: ServerResponse,
  status: 413 | 429,
  headers: Record<string, string | number>
): void {
  res.writeHead(status, { ...BASE_HEADERS, ...headers, Connection: "close" })
  res.end()
}

function exchange(
  service: JackboxService,
  req: IncomingMessage,
  res: ServerResponse,
  retryMs: number | null
): void {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined
  const allowed = service.allowedShelfOrigin(origin)
  const cors = () => corsHeaders(allowed)
  if (retryMs !== null) {
    refuseUnread(res, 429, { ...cors(), "Retry-After": Math.ceil(retryMs / 1000) })
    return
  }
  readBody(req)
    .then(async (body) => {
      if (body === null) {
        refuseUnread(res, 413, cors())
        return
      }
      const result = await service.exchangeSeat(body.trim(), origin)
      if (result.status !== 204 || !allowed) {
        res.writeHead(403, { ...BASE_HEADERS, ...cors() })
        res.end()
        return
      }
      res.writeHead(204, {
        ...BASE_HEADERS,
        ...corsHeaders(allowed),
        "Referrer-Policy": "no-referrer",
        "Set-Cookie": seatCookieHeader(result.cookie),
      })
      res.end()
    })
    .catch((error: Error) => {
      console.error("[jackbox] seat exchange failed:", error.message)
      if (res.headersSent) return
      res.writeHead(503, { ...BASE_HEADERS, ...cors() })
      res.end()
    })
}
