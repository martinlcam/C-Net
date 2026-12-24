/**
 * Click through the Jackbox shelf locally, with no Nitro, no edge VM and no Google:
 *
 *   bun run db:start          # Postgres + Redis (or any REDIS_URL)
 *   bun run jackbox:dev
 *   open http://cnet.localhost:8080/__dev/signin   (Chrome or Firefox: *.localhost is loopback)
 *
 * It starts the API and the web app with the Jackbox variables set, a fake launch agent on the
 * Redis command channel, a fake edge (stream host) that asks the real authz listener, and a
 * front door on :8080 that does what CT 110's Caddy and the tunnels do:
 *
 *   cnet.localhost:8080          the main site (martin.cam)     /svc -> API, rest -> web
 *   jackbox.cnet.localhost:8080  the shelf (jackbox.martin.cam) /svc -> API, rest -> web
 *   stream.cnet.localhost:8080   the stream host -> fake edge -> authz (/_jbx/seat: exchange)
 *
 * As on martin.cam, every cookie is host-only: the sign-in is the main site's, the shelf gets
 * its own session through the hand-off at /jackbox/go, and the stream host its seat cookie.
 * Chrome and Firefox take Secure cookies over http on *.localhost, so the __Host- ones work.
 * Google sign-in is replaced by /__dev/signin, which signs a session for an allowlisted email.
 * Dev only: it refuses to run with NODE_ENV=production.
 */

import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { type Server, type ServerWebSocket, type Subprocess, spawn } from "bun"
import "@cnet/core/env"
import { parseAllowlist } from "@cnet/core/access/allowlist"
import jwt from "jsonwebtoken"
import { FakeAgent } from "../test/jackbox/fake-agent"
import { startFakeEdge } from "../test/jackbox/fake-edge"

if (process.env.NODE_ENV === "production") {
  console.error("jackbox:dev is for development only.")
  process.exit(1)
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")
const DOMAIN = "cnet.localhost"
const PORT = Number(process.env.JACKBOX_DEV_PORT ?? 8080)
const SITE = `http://${DOMAIN}:${PORT}`
const SHELF = `http://jackbox.${DOMAIN}:${PORT}`
const STREAM = `http://stream.${DOMAIN}:${PORT}`
const API = "http://127.0.0.1:4000"
const WEB = "http://127.0.0.1:3001"
const AUTHZ_PORT = 4005
const EDGE_PORT = 8090
const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379"
const SECRET = "jackbox-dev-only-command-secret"
const SEAT_SECRET = "jackbox-dev-only-seat-secret"
const AUTH_SECRET = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "jackbox-dev-secret"
const ALLOWLIST =
  process.env.VAULT_ALLOWLIST ??
  JSON.stringify([
    { email: "martin@cnet.localhost", role: "super" },
    { email: "friend@cnet.localhost", role: "storage" },
    { email: "another@cnet.localhost", role: "storage" },
  ])

const env: Record<string, string> = {
  ...(process.env as Record<string, string>),
  NODE_ENV: "development",
  AUTH_SECRET,
  VAULT_ALLOWLIST: ALLOWLIST,
  REDIS_URL,
  JACKBOX_CMD_SECRET: SECRET,
  JACKBOX_SEAT_SECRET: SEAT_SECRET,
  JACKBOX_URL: `${SHELF}/`,
  JACKBOX_STREAM_URL: `${STREAM}/`,
  JACKBOX_AUTHZ_PORT: String(AUTHZ_PORT),
  NEXT_PUBLIC_API_URL: "/svc",
  NEXT_PUBLIC_SITE_URL: SITE,
  CORS_ORIGIN: `${SITE},${SHELF}`,
  ALLOWED_PAGE_ORIGINS: `${SITE},${SHELF}`,
}

const children: Subprocess[] = []
function run(cwd: string, cmd: string[]) {
  const child = spawn({ cmd, cwd: resolve(root, cwd), env, stdout: "inherit", stderr: "inherit" })
  children.push(child)
}

run("apps/api", ["bun", "run", "src/index.ts"])
run("apps/web", ["bunx", "next", "dev", "-p", "3001"])

const agent = new FakeAgent({
  redisUrl: REDIS_URL,
  secret: SECRET,
  heartbeatMs: 2000,
  stepMs: 4000,
})
await agent.start()
const edge = startFakeEdge(`http://127.0.0.1:${AUTHZ_PORT}/jackbox/authz`, EDGE_PORT)

function devSignInPage(): Response {
  const people = parseAllowlist(ALLOWLIST)
  const links = people
    .map(
      (p) =>
        `<li><a href="/__dev/signin?as=${encodeURIComponent(p.email)}">${p.email}</a> (${p.role})</li>`
    )
    .join("")
  return new Response(
    `<!doctype html><meta charset="utf-8"><title>Dev sign-in</title>
<body style="font:16px system-ui;margin:40px"><h1>Dev sign-in</h1><p>Sign in as:</p><ul>${links}</ul>
<p><a href="/__dev/signout">Sign out</a></p></body>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } }
  )
}

/* The name next-auth uses over plain http in development, host-only as on martin.cam. */
const SESSION_COOKIE = "authjs.session-token"

function sessionCookie(value: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`
}

async function forward(req: Request, target: string, path: string): Promise<Response> {
  const url = new URL(req.url)
  const headers = new Headers(req.headers)
  headers.set("x-forwarded-host", url.host)
  headers.set("x-forwarded-proto", "http")
  const res = await fetch(`${target}${path}${url.search}`, {
    method: req.method,
    headers,
    body: req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer(),
    redirect: "manual",
  })
  // fetch has already undone any compression; say so, or the browser waits for gzip bytes.
  const out = new Headers(res.headers)
  out.delete("content-encoding")
  out.delete("content-length")
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out })
}

type Pipe = { target: string; upstream?: WebSocket; queue: (string | Buffer)[] }

/* Next dev's HMR socket goes through the front door too. */
const sockets = {
  open(ws: ServerWebSocket<Pipe>) {
    const upstream = new WebSocket(ws.data.target)
    upstream.binaryType = "nodebuffer"
    ws.data.upstream = upstream
    upstream.onopen = () => {
      for (const m of ws.data.queue) upstream.send(m)
      ws.data.queue = []
    }
    upstream.onmessage = (e) => ws.send(e.data as string | Buffer)
    upstream.onclose = () => ws.close()
    upstream.onerror = () => ws.close()
  },
  message(ws: ServerWebSocket<Pipe>, message: string | Buffer) {
    const up = ws.data.upstream
    if (up?.readyState === WebSocket.OPEN) up.send(message)
    else ws.data.queue.push(message)
  },
  close(ws: ServerWebSocket<Pipe>) {
    ws.data.upstream?.close()
  },
}

async function frontDoor(req: Request, server: Server): Promise<Response | undefined> {
  const url = new URL(req.url)
  if (req.headers.get("upgrade")?.toLowerCase() === "websocket") {
    const data: Pipe = {
      target: `${WEB.replace(/^http/, "ws")}${url.pathname}${url.search}`,
      queue: [],
    }
    return server.upgrade(req, { data })
      ? undefined
      : new Response("Upgrade failed", { status: 400 })
  }
  const host = (req.headers.get("host") ?? "").replace(/:\d+$/, "")
  if (host === `stream.${DOMAIN}`) {
    return forward(req, `http://127.0.0.1:${edge.port}`, url.pathname)
  }
  if (url.pathname === "/__dev/signin") {
    const email = url.searchParams.get("as")?.toLowerCase()
    const entry = parseAllowlist(ALLOWLIST).find((p) => p.email === email)
    if (!entry) return devSignInPage()
    const name = entry.email.split("@")[0].replace(/^./, (c) => c.toUpperCase())
    const token = jwt.sign(
      { id: entry.email, sub: entry.email, email: entry.email, name, role: entry.role },
      AUTH_SECRET,
      {
        expiresIn: 30 * 24 * 60 * 60,
      }
    )
    return new Response(null, {
      status: 303,
      headers: { Location: `${SHELF}/`, "Set-Cookie": sessionCookie(token, 30 * 24 * 60 * 60) },
    })
  }
  if (url.pathname === "/__dev/signout") {
    return new Response(null, {
      status: 303,
      headers: { Location: "/__dev/signin", "Set-Cookie": sessionCookie("", 0) },
    })
  }
  if (url.pathname.startsWith("/svc/")) return forward(req, API, url.pathname.slice(4))
  return forward(req, WEB, url.pathname)
}

// Loopback only, on both families: browsers may try ::1 first for *.localhost.
const fronts = ["127.0.0.1", "::1"].map((hostname) =>
  Bun.serve<Pipe>({ port: PORT, hostname, fetch: frontDoor, websocket: sockets })
)

console.log(`
Jackbox dev is up.
  sign in:  ${SITE}/__dev/signin
  shelf:    ${SHELF}/
  stream:   ${STREAM}/ (fake edge on :${edge.port}, authz on :${AUTHZ_PORT})
  agent:    fake, on ${REDIS_URL}
Ctrl-C stops everything.`)

function shutdown() {
  for (const f of fronts) f.stop(true)
  edge.stop()
  void agent.close()
  for (const c of children) c.kill()
  process.exit(0)
}
process.on("SIGINT", shutdown)
process.on("SIGTERM", shutdown)
