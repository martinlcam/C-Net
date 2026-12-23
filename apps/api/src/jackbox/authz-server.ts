import { createServer, type Server } from "node:http"
import type { JackboxService } from "./service"

/*
 * The edge's forward_auth target (plan 5.3): GET /jackbox/authz on its own loopback listener,
 * reached only through CT 110 Caddy's :8443 site, never through /svc. It answers 204 with
 * X-Jbx-Role, or a static refusal. It never redirects and never sets a cookie: a refusal shows
 * inside the shelf's frame, and must not send anyone to Google from there.
 */

const REFUSED = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Not seated</title>
<style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#111;color:#eee;
font:16px system-ui,sans-serif}</style></head><body><p>Not seated. Use the shelf.</p></body></html>`

const BASE_HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }

export function createAuthzServer(service: JackboxService): Server {
  return createServer((req, res) => {
    const path = (req.url ?? "").split("?")[0]
    if (req.method !== "GET" || path !== "/jackbox/authz") {
      res.writeHead(404, BASE_HEADERS).end()
      return
    }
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
  })
}
