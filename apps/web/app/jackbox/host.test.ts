import { describe, expect, test } from "bun:test"
import { hostName, MAX_HOST_CHARS } from "./host"

const status = (state: string, owner: string | null, youAreOwner = false) =>
  ({ state, owner, youAreOwner }) as Parameters<typeof hostName>[0]

describe("hostName", () => {
  test("is the name the machine gives for whoever started the game", () => {
    expect(hostName(status("starting", "Ada Lovelace"), false, "Grace")).toBe("Ada Lovelace")
    expect(hostName(status("running", "Ada Lovelace"), false, "Grace")).toBe("Ada Lovelace")
    expect(hostName(status("error", "Ada"), false, null)).toBe("Ada")
    expect(hostName(status("stopping", "Ada"), false, null)).toBe("Ada")
  })

  test("is nobody while nothing is in the machine", () => {
    expect(hostName(null, false, "Grace")).toBeNull()
    expect(hostName(status("idle", null), false, "Grace")).toBeNull()
    expect(hostName(status("idle", "Ada"), false, "Grace")).toBeNull()
    expect(hostName(status("offline", null), true, "Grace")).toBeNull()
  })

  test("is the person at the page while their own pick is still on its way", () => {
    expect(hostName(status("starting", null), true, "Grace Hopper")).toBe("Grace Hopper")
    expect(hostName(status("starting", null, true), false, "Grace Hopper")).toBe("Grace Hopper")
  })

  test("names nobody for a game the machine has not put a name to", () => {
    expect(hostName(status("running", null), false, "Grace")).toBeNull()
    expect(hostName(status("running", "   "), false, "Grace")).toBeNull()
  })

  test("falls back to You when the person at the page has no name", () => {
    expect(hostName(status("starting", null), true, "")).toBe("You")
    expect(hostName(status("starting", null), true, null)).toBe("You")
    expect(hostName(status("starting", null), true, "  \n ")).toBe("You")
  })

  test("tidies white space and cuts a very long name", () => {
    expect(hostName(status("running", "  Ada \n  Lovelace "), false, null)).toBe("Ada Lovelace")
    const long = hostName(status("running", "x".repeat(200)), false, null) ?? ""
    expect(Array.from(long)).toHaveLength(MAX_HOST_CHARS)
    expect(long.endsWith("…")).toBe(true)
  })
})
