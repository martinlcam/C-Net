import type { NextFunction, Request, Response } from "express"

type Window = { count: number; resetAt: number }

/**
 * Counts attempts per key in fixed windows of `windowMs`, in memory (there is one API process).
 * `hit` counts one attempt and answers whether it is within `max`, and if not, how many ms are
 * left in the window.
 */
export function rateCounter(max: number, windowMs: number) {
  const windows = new Map<string, Window>()

  return (key: string, now = Date.now()): { ok: true } | { ok: false; retryMs: number } => {
    if (windows.size > 10_000) {
      for (const [k, window] of windows) if (window.resetAt <= now) windows.delete(k)
    }
    const open = windows.get(key)
    const window = open && open.resetAt > now ? open : { count: 0, resetAt: now + windowMs }
    window.count += 1
    windows.set(key, window)
    return window.count <= max ? { ok: true } : { ok: false, retryMs: window.resetAt - now }
  }
}

/**
 * At most `max` requests per client address in each `windowMs`. For the public write routes,
 * where nothing else slows a script down.
 *
 * The address is Cloudflare's CF-Connecting-IP: the tunnel is the only way in, and `req.ip`
 * would be Caddy on localhost for everyone.
 */
export function rateLimit(max: number, windowMs: number) {
  const hit = rateCounter(max, windowMs)

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now()
    const result = hit(String(req.headers["cf-connecting-ip"] ?? req.ip), now)
    if (result.ok) {
      next()
      return
    }
    const message = "Too many requests; try again in a few minutes"
    res.setHeader("Retry-After", Math.ceil(result.retryMs / 1000))
    // both keys: the contact form reads `success`, the score board reads `error`
    res.status(429).json({ success: false, error: message, message })
  }
}
