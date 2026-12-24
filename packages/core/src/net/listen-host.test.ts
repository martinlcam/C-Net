import { describe, expect, it } from "bun:test"
import { LOOPBACK, listenHost } from "./listen-host"

describe("listenHost", () => {
  it("is loopback in production", () => {
    expect(listenHost("API_HOST", { NODE_ENV: "production" })).toBe(LOOPBACK)
  })

  it("is loopback when NODE_ENV is unset or anything but development", () => {
    expect(listenHost("API_HOST", {})).toBe(LOOPBACK)
    expect(listenHost("API_HOST", { NODE_ENV: "test" })).toBe(LOOPBACK)
  })

  it("leaves the runtime default in development", () => {
    expect(listenHost("API_HOST", { NODE_ENV: "development" })).toBeUndefined()
  })

  it("takes the service's own variable first, trimmed", () => {
    expect(listenHost("API_HOST", { NODE_ENV: "production", API_HOST: " 0.0.0.0 " })).toBe(
      "0.0.0.0"
    )
    expect(listenHost("REALTIME_HOST", { NODE_ENV: "development", REALTIME_HOST: "::1" })).toBe(
      "::1"
    )
  })

  it("ignores a blank variable", () => {
    expect(listenHost("API_HOST", { NODE_ENV: "production", API_HOST: "  " })).toBe(LOOPBACK)
  })
})
