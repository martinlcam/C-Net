import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import { join } from "node:path"
import type { Subprocess } from "bun"
import { refuseForeignOrigin } from "../src/origin"

/*
 * Starts the real realtime server and opens /bd/live (the public topic) with different
 * Origins. Redis need not be up: the server answers handshakes while its subscriber retries.
 */
const PORT = 40_000 + Math.floor(Math.random() * 10_000)
let proc: Subprocess

beforeAll(async () => {
  proc = Bun.spawn(["bun", join(import.meta.dir, "../src/server.ts")], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      REALTIME_PORT: String(PORT),
      ALLOWED_PAGE_ORIGINS: "",
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    },
    stdout: "ignore",
    stderr: "ignore",
  })
  for (let i = 0; i < 100; i++) {
    const ok = await fetch(`http://127.0.0.1:${PORT}/health`).then(
      (r) => r.ok,
      () => false
    )
    if (ok) return
    await Bun.sleep(50)
  }
  throw new Error("realtime did not start")
})

afterAll(() => {
  proc.kill()
})

function open(origin?: string): Promise<"open" | "refused"> {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/bd/live`, {
      headers: origin ? { Origin: origin } : {},
    } as unknown as string[])
    ws.onopen = () => {
      ws.close()
      resolve("open")
    }
    ws.onerror = () => resolve("refused")
  })
}

describe("origin gate on /ws", () => {
  it("accepts martin.cam and jackbox.martin.cam pages", async () => {
    expect(await open("https://martin.cam")).toBe("open")
    expect(await open("https://jackbox.martin.cam")).toBe("open")
  })
  it("accepts a client that sends no Origin (wscat, the fake publisher)", async () => {
    expect(await open()).toBe("open")
  })
  it("refuses the stream host, a foreign site and a sandboxed frame", async () => {
    expect(await open("https://stream.martin.cam")).toBe("refused")
    expect(await open("https://evil.example")).toBe("refused")
    expect(await open("null")).toBe("refused")
  })
  it("answers a foreign origin's plain request with 403", async () => {
    const r = await fetch(`http://127.0.0.1:${PORT}/bd/live`, {
      headers: { Origin: "https://evil.example" },
    })
    expect(r.status).toBe(403)
  })
})

describe("refuseForeignOrigin", () => {
  const allowed = new Set(["https://martin.cam"])
  const req = (origin?: string) =>
    new Request("http://x/bd/live", { headers: origin ? { Origin: origin } : {} })
  it("passes C-Net's pages and clients without an Origin", () => {
    expect(refuseForeignOrigin(req("https://martin.cam"), allowed)).toBeNull()
    expect(refuseForeignOrigin(req(), allowed)).toBeNull()
  })
  it("answers 403 to anyone else", () => {
    expect(refuseForeignOrigin(req("https://stream.martin.cam"), allowed)?.status).toBe(403)
  })
})
