import cookieParser from "cookie-parser"
import cors, { type CorsOptions } from "cors"
import express from "express"
import { RegisterRoutes } from "./generated/routes"
import { registerMediaStream } from "./media/stream"
import { errorHandler } from "./middleware/error.middleware"
import { rateLimit } from "./middleware/rate-limit.middleware"
import { registerYtDownload } from "./utilities/download"
import { registerVaultDownload } from "./vault/download"
import { registerVaultZip } from "./vault/zip"

const defaultDevOrigins = ["http://localhost:3001", "http://127.0.0.1:3001"]

// The loose rules below are for development only, and only when the process says so
// explicitly: a server whose NODE_ENV is missing or misspelt gets the strict ones.
const isDev = () => process.env.NODE_ENV === "development"

function isPrivateLanDevOrigin(origin: string): boolean {
  if (!isDev()) return false
  try {
    const u = new URL(origin)
    if (u.port !== "3001") return false
    if (u.protocol !== "http:" && u.protocol !== "https:") return false
    const h = u.hostname
    if (h === "localhost" || h === "127.0.0.1") return true
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(h)) return true
    return false
  } catch {
    return false
  }
}

function parseAllowlist(): string[] {
  const raw = process.env.CORS_ORIGIN?.trim()
  if (!raw) return [...defaultDevOrigins]
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
}

const corsOptions: CorsOptions = {
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "Range"],
}

function corsOriginCallback(
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void
) {
  const allowlist = parseAllowlist()
  if (!origin) {
    callback(null, true)
    return
  }
  if (allowlist.includes(origin)) {
    callback(null, true)
    return
  }
  if (isPrivateLanDevOrigin(origin)) {
    callback(null, true)
    return
  }
  callback(null, false)
}

export function createApp(): express.Express {
  const app = express()

  // CORS must run before body parsers so OPTIONS preflight gets headers reliably (Express 5 + fetch preflight).
  app.use(
    cors({
      ...corsOptions,
      // In dev, reflect any request Origin (avoids mismatched CORS_ORIGIN vs actual dev URL).
      origin: isDev() ? true : corsOriginCallback,
    })
  )
  app.use(express.json())
  // Parse cookies so the JWT auth middleware can read the NextAuth session cookie.
  app.use(cookieParser())

  // Signed binary download/stream routes (auth is the URL signature, not a session).
  // Registered before tsoa so the raw streaming handlers own these paths.
  registerVaultDownload(app)
  registerVaultZip(app)
  registerMediaStream(app)
  registerYtDownload(app)

  // The two public write routes. Loose enough that a person never meets them: a handful of
  // messages, or a classroom on one address playing the game, in any ten minutes.
  const TEN_MINUTES = 10 * 60 * 1000
  app.post("/contact", rateLimit(5, TEN_MINUTES))
  app.post("/bfida/scores", rateLimit(60, TEN_MINUTES))

  RegisterRoutes(app)

  app.use(errorHandler)

  return app
}
