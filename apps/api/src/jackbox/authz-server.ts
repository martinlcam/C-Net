import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { SEAT_EXCHANGE_PATH, seatCookieHeader } from "@cnet/core/jackbox/seat"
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

/** A ticket is a few hundred bytes; anything much longer is not one. */
const MAX_TICKET_BYTES = 2048

export function createAuthzServer(service: JackboxService): Server {
  return createServer((req, res) => {
    const path = (req.url ?? "").split("?")[0]
    if (req.method === "GET" && path === "/jackbox/authz") {
      authz(service, req, res)
      return
    }
    if (req.method === "POST" && path === SEAT_EXCHANGE_PATH) {
      exchange(service, req, res)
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

/** The body as text, or null past the size limit. */
function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    // Past the limit the rest is read and dropped, so the refusal can still be sent.
    req.on("data", (chunk: Buffer) => {
      size += chunk.length
      if (size <= MAX_TICKET_BYTES) chunks.push(chunk)
    })
    req.on("end", () =>
      resolve(size > MAX_TICKET_BYTES ? null : Buffer.concat(chunks).toString("utf8"))
    )
    req.on("error", reject)
  })
}

/**
 * The shelf's fetch is cross-origin (jackbox.martin.cam to stream.martin.cam) with credentials, so the
 * answer names the shelf's origin for CORS, letting the shelf see whether it worked. A request
 * from any other origin gets no CORS headers, and no cookie.
 */
function corsHeaders(origin: string | undefined, allowed: boolean): Record<string, string> {
  if (!origin || !allowed) return { Vary: "Origin" }
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin",
  }
}

function exchange(service: JackboxService, req: IncomingMessage, res: ServerResponse): void {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined
  readBody(req)
    .then(async (body) => {
      const result =
        body === null ? { status: 403 as const } : await service.exchangeSeat(body.trim(), origin)
      if (result.status !== 204 || !origin) {
        res.writeHead(403, {
          ...BASE_HEADERS,
          ...corsHeaders(origin, service.isShelfOrigin(origin)),
        })
        res.end()
        return
      }
      res.writeHead(204, {
        ...BASE_HEADERS,
        ...corsHeaders(origin, true),
        "Referrer-Policy": "no-referrer",
        "Set-Cookie": seatCookieHeader(result.cookie),
      })
      res.end()
    })
    .catch((error: Error) => {
      console.error("[jackbox] seat exchange failed:", error.message)
      if (res.headersSent) return
      res.writeHead(503, { ...BASE_HEADERS, ...corsHeaders(origin, service.isShelfOrigin(origin)) })
      res.end()
    })
}
