import type { NextFunction, Request, Response } from "express"

type Window = { count: number; resetAt: number }

/**
 * At most `max` requests per client address in each `windowMs`, counted in memory (there is
 * one API process). For the public write routes, where nothing else slows a script down.
 *
 * The address is Cloudflare's CF-Connecting-IP: the tunnel is the only way in, and `req.ip`
 * would be Caddy on localhost for everyone.
 */
export function rateLimit(max: number, windowMs: number) {
  const windows = new Map<string, Window>()

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now()
    if (windows.size > 10_000) {
      for (const [key, window] of windows) if (window.resetAt <= now) windows.delete(key)
    }

    const key = String(req.headers["cf-connecting-ip"] ?? req.ip)
    const open = windows.get(key)
    const window = open && open.resetAt > now ? open : { count: 0, resetAt: now + windowMs }
    window.count += 1
    windows.set(key, window)

    if (window.count <= max) {
      next()
      return
    }
    const message = "Too many requests; try again in a few minutes"
    res.setHeader("Retry-After", Math.ceil((window.resetAt - now) / 1000))
    // both keys: the contact form reads `success`, the score board reads `error`
    res.status(429).json({ success: false, error: message, message })
  }
}
