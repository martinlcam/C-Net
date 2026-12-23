import { allowedPageOrigins, wsOriginAllowed } from "@cnet/core/access/origin-gate"

/**
 * The answer for a request from a page that is not C-Net's, or null to carry on. A browser
 * always sends Origin on a WebSocket handshake, so this refuses a foreign page before any
 * topic or token is looked at. See packages/core/src/access/origin-gate.ts.
 */
export function refuseForeignOrigin(
  req: Request,
  allowed: Set<string> = allowedPageOrigins()
): Response | null {
  if (wsOriginAllowed(req.headers.get("origin"), allowed)) return null
  return new Response("origin not allowed", { status: 403 })
}
