import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import type { Server } from "node:http"
import { SEAT_COOKIE, SEAT_EXCHANGE_PATH } from "@cnet/core/jackbox/seat"
import { createAuthzServer } from "../../src/jackbox/authz-server"
import { jackboxConfig } from "../../src/jackbox/config"
import { JackboxService } from "../../src/jackbox/service"
import type { JackboxStore } from "../../src/jackbox/store"

/*
 * The seat exchange's CORS answer, without Redis. The service's exchange is replaced by one that
 * seats every ticket, the worst case: even then, only the configured shelf origin may be named in
 * Access-Control-Allow-Origin, and only it gets a seat cookie. Whatever else a request says in
 * Origin is never written back.
 */

const SECRETS = {
  JACKBOX_CMD_SECRET: "cmd-secret-0123456789",
  JACKBOX_SEAT_SECRET: "seat-secret-9876543210",
}

const HOSTILE: (string | null)[] = [
  "https://evil.example",
  "https://martin.cam.evil.example",
  "https://evilmartin.cam",
  "https://jackbox.martin.cam.evil.example",
  "http://martin.cam",
  "https://martin.cam",
  "https://www.martin.cam",
  "https://stream.martin.cam",
  "http://jackbox.martin.cam",
  "null",
  "https://jackbox.martin.cam:8443",
  "https://jackbox.martin.cam:443",
  "https://JACKBOX.MARTIN.CAM",
  "https://Jackbox.Martin.Cam",
  "https://jackbox.martin.cam.",
  "https://jackbox.martin.cam/",
  "https://jackbox.martin.cam, https://evil.example",
  "https://evil.example https://jackbox.martin.cam",
  "https://jackbox.martin.cam\t.evil.example",
  null,
]

type Answer = {
  status: number
  allowOrigin: string | null
  allowCredentials: string | null
  vary: string | null
  cookies: string[]
}

function serve(env: Record<string, string>) {
  const config = jackboxConfig({ ...SECRETS, ...env })
  if (!config) throw new Error("jackbox config is off")
  const service = new JackboxService(
    config,
    {} as JackboxStore,
    async () => 0,
    () => {}
  )
  // Seats any ticket from any origin: the listener must still not name or seat a foreign page.
  service.exchangeSeat = async () => ({ status: 204, cookie: "seat-value" })
  const server: Server = createAuthzServer(service, {
    perAddress: 1000,
    total: 1000,
    windowMs: 60_000,
  })
  let url = ""
  return {
    async start() {
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()))
      const a = server.address()
      if (!a || typeof a === "string") throw new Error("no port")
      url = `http://127.0.0.1:${a.port}${SEAT_EXCHANGE_PATH}`
    },
    async stop() {
      server.closeAllConnections?.()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    },
    async exchange(origin: string | null): Promise<Answer> {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain", ...(origin === null ? {} : { Origin: origin }) },
        body: "a-ticket",
      })
      await res.arrayBuffer()
      return {
        status: res.status,
        allowOrigin: res.headers.get("access-control-allow-origin"),
        allowCredentials: res.headers.get("access-control-allow-credentials"),
        vary: res.headers.get("vary"),
        cookies: res.headers.getSetCookie(),
      }
    },
  }
}

describe("seat exchange CORS, production shelf (jackbox.martin.cam)", () => {
  const api = serve({})
  beforeAll(() => api.start())
  afterAll(() => api.stop())

  test("the shelf is named, with credentials and Vary: Origin, and seated", async () => {
    const ok = await api.exchange("https://jackbox.martin.cam")
    expect(ok.status).toBe(204)
    expect(ok.allowOrigin).toBe("https://jackbox.martin.cam")
    expect(ok.allowCredentials).toBe("true")
    expect(ok.vary).toBe("Origin")
    expect(ok.cookies.length).toBe(1)
    expect(ok.cookies[0]).toStartWith(`${SEAT_COOKIE}=seat-value`)
  })

  for (const origin of HOSTILE) {
    test(`${JSON.stringify(origin)} is neither named nor seated`, async () => {
      const r = await api.exchange(origin)
      expect(r.status).toBe(403)
      expect(r.allowOrigin).toBeNull()
      expect(r.allowCredentials).toBeNull()
      expect(r.vary).toBe("Origin")
      expect(r.cookies).toEqual([])
    })
  }
})

describe("seat exchange CORS, local development shelf", () => {
  const SHELF = "http://jackbox.cnet.localhost:3000"
  const api = serve({ NODE_ENV: "development", JACKBOX_URL: `${SHELF}/` })
  beforeAll(() => api.start())
  afterAll(() => api.stop())

  test("the dev shelf is named and seated", async () => {
    const ok = await api.exchange(SHELF)
    expect(ok.status).toBe(204)
    expect(ok.allowOrigin).toBe(SHELF)
    expect(ok.allowCredentials).toBe("true")
  })

  test("the production shelf, other ports and other dev hosts are not", async () => {
    for (const origin of [
      "https://jackbox.martin.cam",
      "http://jackbox.cnet.localhost:3001",
      "http://jackbox.cnet.localhost",
      "http://cnet.localhost:3000",
      "http://localhost:3001",
    ]) {
      const r = await api.exchange(origin)
      expect(r.status).toBe(403)
      expect(r.allowOrigin).toBeNull()
      expect(r.cookies).toEqual([])
    }
  })
})
