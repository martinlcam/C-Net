import { SHARED_SESSION_COOKIE } from "@cnet/core/access/session-cookie"
import { shelfCookieHeader } from "@cnet/core/jackbox/seat"
import express, { type Express, type NextFunction, type Request, type Response } from "express"
import { rateLimit } from "../middleware/rate-limit.middleware"
import { getJackbox } from "./runtime"

/*
 * POST /jackbox/claim, on the shelf host (jackbox.martin.cam/svc/jackbox/claim): the shelf
 * host's half of the hand-off (docs/jackbox.md). martin.cam/jackbox/go posts a one-time code
 * here as a top-level form submission, and the answer sets the shelf session cookie on this
 * host and sends the browser on to the shelf with a 303.
 *
 * A form post, not a link: the code is in the body, so it is never in a URL, a server or proxy
 * log line, the history or a Referer. It is single use and lives 30 s either way. Only a post
 * whose Origin is the main site is taken, so no other page can sign someone in to the shelf
 * as somebody else.
 *
 * A plain Express route rather than tsoa: the body is a urlencoded form and the answer a
 * redirect with a cookie, neither of which the JSON controllers do.
 */

const CLAIM_PATH = "/jackbox/claim"

const page = (message: string, retry: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Jackbox</title>
<meta name="referrer" content="no-referrer"><style>body{margin:0;display:grid;place-items:center;
min-height:100vh;font:16px system-ui,sans-serif}</style></head><body><p>${message}
<a href="${retry}">Try again</a></p></body></html>`

const HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
}

export function registerJackboxClaim(app: Express): void {
  const TEN_MINUTES = 10 * 60 * 1000
  app.post(
    CLAIM_PATH,
    rateLimit(30, TEN_MINUTES),
    express.urlencoded({ extended: false, limit: "4kb", parameterLimit: 2 }),
    (req: Request, res: Response) => {
      void claim(req, res)
    },
    // A body the parser refuses (too long, too many fields) is no code: say so, no stack.
    (_error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      res.status(413).set(HEADERS).end()
    }
  )
}

async function claim(req: Request, res: Response): Promise<void> {
  const service = getJackbox()
  if (!service) {
    res.status(404).json({ message: "Not found" })
    return
  }
  const config = service.urls()
  const retry = `${config.siteOrigin}/jackbox/go`
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : ""
  try {
    const result = await service.claim(code, req.get("origin"))
    if (result.status !== 303) {
      res
        .status(403)
        .set({ ...HEADERS, "Content-Type": "text/html; charset=utf-8" })
        .send(page("That sign-in link has expired or was already used.", retry))
      return
    }
    // The old sign-in cookie on Domain=<the main site>, if the browser still has it: this host
    // may expire a cookie of its parent domain. The main site does this too
    // (apps/web/lib/session-move.ts); this catches a browser that has not been there since.
    const siteHost = new URL(config.siteOrigin).hostname
    res
      .status(303)
      .set({ ...HEADERS, Location: config.shelfUrl })
      .append("Set-Cookie", [
        shelfCookieHeader(result.cookie),
        `${SHARED_SESSION_COOKIE}=; Domain=${siteHost}; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`,
      ])
      .end()
  } catch (error) {
    // Redis or the revocation list is down: fail closed, and say so plainly.
    console.error("[jackbox] claim failed:", (error as Error).message)
    res
      .status(503)
      .set({ ...HEADERS, "Content-Type": "text/html; charset=utf-8" })
      .send(page("The shelf could not sign you in just now.", retry))
  }
}
