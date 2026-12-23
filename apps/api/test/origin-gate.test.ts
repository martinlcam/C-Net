import "@cnet/core/env"
import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import type { Server } from "node:http"
import { createApp } from "../src/server"

/*
 * The origin gate on the real Express app. A refused request answers 403 `{error:"origin"}`
 * before any route runs; one that passes reaches its route, which for the signed-in write
 * used here (POST /vault/uploads with no session) is a 401.
 */
let server: Server
let base = ""
const savedEnv = {
  NODE_ENV: process.env.NODE_ENV,
  ALLOWED_PAGE_ORIGINS: process.env.ALLOWED_PAGE_ORIGINS,
}

beforeAll(async () => {
  process.env.NODE_ENV = "production"
  process.env.ALLOWED_PAGE_ORIGINS = ""
  const app = createApp()
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve())
  })
  const addr = server.address()
  if (!addr || typeof addr === "string") throw new Error("no port")
  base = `http://127.0.0.1:${addr.port}`
})

afterAll(async () => {
  server.closeAllConnections?.()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) Reflect.deleteProperty(process.env, k)
    else process.env[k] = v
  }
})

async function call(method: string, path: string, headers: Record<string, string> = {}) {
  const r = await fetch(`${base}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: method === "GET" || method === "HEAD" ? undefined : "{}",
  })
  const body = (await r.json().catch(() => null)) as { error?: string } | null
  return { status: r.status, refused: r.status === 403 && body?.error === "origin" }
}

const site = (sfs: string, origin?: string) => ({
  "Sec-Fetch-Site": sfs,
  ...(origin ? { Origin: origin } : {}),
})

describe("origin gate on the API", () => {
  it("lets martin.cam's own fetches through, reads and writes", async () => {
    expect(await call("GET", "/health", site("same-origin", "https://martin.cam"))).toEqual({
      status: 200,
      refused: false,
    })
    const write = await call("POST", "/vault/uploads", site("same-origin", "https://martin.cam"))
    expect(write).toEqual({ status: 401, refused: false })
  })

  it("lets invite.martin.cam's same-origin calls through", async () => {
    const r = await call("POST", "/vault/uploads", site("same-origin", "https://invite.martin.cam"))
    expect(r.refused).toBe(false)
  })

  it("lets an allowed sibling page through cross-host", async () => {
    const r = await call("POST", "/vault/uploads", site("same-site", "https://jackbox.martin.cam"))
    expect(r.refused).toBe(false)
  })

  it("refuses another martin.cam host, reads and writes", async () => {
    expect(
      (await call("GET", "/health", site("same-site", "https://stream.martin.cam"))).refused
    ).toBe(true)
    expect(
      (await call("POST", "/vault/uploads", site("same-site", "https://stream.martin.cam"))).refused
    ).toBe(true)
  })

  it("refuses a foreign site's write and its CORS preflight", async () => {
    expect(
      (await call("POST", "/vault/uploads", site("cross-site", "https://evil.example"))).refused
    ).toBe(true)
    const pre = await fetch(`${base}/vault/uploads`, {
      method: "OPTIONS",
      headers: {
        ...site("cross-site", "https://evil.example"),
        "Access-Control-Request-Method": "POST",
      },
    })
    expect(pre.status).toBe(403)
  })

  it("lets curl, cron and other server callers through as before", async () => {
    expect(await call("GET", "/health")).toEqual({ status: 200, refused: false })
    expect((await call("POST", "/vault/uploads")).refused).toBe(false)
  })

  it("refuses a header-less write that names a foreign Origin", async () => {
    expect((await call("POST", "/vault/uploads", { Origin: "https://evil.example" })).refused).toBe(
      true
    )
  })

  it("lets a link from another site open a /svc URL at the top level", async () => {
    const r = await call("GET", "/health", {
      ...site("cross-site"),
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Dest": "document",
    })
    expect(r).toEqual({ status: 200, refused: false })
  })
})
