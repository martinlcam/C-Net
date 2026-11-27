import { describe, expect, it } from "bun:test"
import { createHash } from "node:crypto"
import { magnetFromHash, magnetFromTorrent } from "./magnet"

const bytes = (s: string) => new TextEncoder().encode(s)
const INFO = `d6:lengthi5e4:name5:a.txt12:piece lengthi16384e6:pieces20:${"x".repeat(20)}e`
const HASH = createHash("sha1").update(INFO).digest("hex")

describe("magnetFromTorrent", () => {
  it("hashes the info section exactly as written and carries the name and trackers", () => {
    const file = bytes(
      `d8:announce14:http://t.one/a13:announce-listll14:http://t.one/ael14:http://t.two/aee4:info${INFO}e`
    )
    expect(magnetFromTorrent(file)).toBe(
      `magnet:?xt=urn:btih:${HASH}&dn=a.txt&tr=${encodeURIComponent("http://t.one/a")}&tr=${encodeURIComponent("http://t.two/a")}`
    )
  })

  it("finds the info section wherever it sits", () => {
    const file = bytes(`d4:info${INFO}8:url-list0:e`)
    expect(magnetFromTorrent(file)).toBe(`magnet:?xt=urn:btih:${HASH}&dn=a.txt`)
  })

  it("rejects things that are not torrents", () => {
    expect(() => magnetFromTorrent(bytes("<html>blocked</html>"))).toThrow()
    expect(() => magnetFromTorrent(bytes("d3:fooi1ee"))).toThrow("no info section")
    expect(() => magnetFromTorrent(bytes("d4:info9999:xe"))).toThrow()
  })
})

describe("magnetFromHash", () => {
  it("lowercases the hash and escapes the name", () => {
    expect(magnetFromHash("ABCDEF", "a b")).toBe("magnet:?xt=urn:btih:abcdef&dn=a%20b")
  })
})
