import { allowedPageOrigins, decideOrigin } from "@cnet/core"
import type { NextFunction, Request, Response } from "express"

/**
 * Refuses a request a browser made from a page that is not one of C-Net's own, before CORS,
 * the body parsers or any route sees it. The rules are `decideOrigin`'s; the allowed origins
 * are read once, when the app is built.
 */
export function originGate(env: Record<string, string | undefined> = process.env) {
  const allowed = allowedPageOrigins(env)
  return (req: Request, res: Response, next: NextFunction): void => {
    const decision = decideOrigin(
      {
        method: req.method,
        origin: req.get("origin"),
        secFetchSite: req.get("sec-fetch-site"),
        secFetchMode: req.get("sec-fetch-mode"),
        secFetchDest: req.get("sec-fetch-dest"),
      },
      allowed,
      env
    )
    if (decision.allow) {
      next()
      return
    }
    res.status(403).json({ error: "origin", message: "Refused: this page may not call C-Net." })
  }
}
