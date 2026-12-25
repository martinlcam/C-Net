import { describe, expect, test } from "bun:test"
import { JACKBOX_PACKS } from "@cnet/core/jackbox/packs"
import { CART_LABEL, coverOf, numeralSet } from "./cart-cover"

describe("coverOf", () => {
  test("every pack on the shelf has a label of its own", () => {
    const seen = new Set<string>()
    for (const pack of JACKBOX_PACKS) {
      const { backdrop, lettering } = coverOf(pack.id)
      seen.add(`${backdrop}/${lettering}`)
    }
    expect(seen.size).toBe(JACKBOX_PACKS.length)
  })

  test("no two packs share a backdrop", () => {
    const backdrops = JACKBOX_PACKS.map((pack) => coverOf(pack.id).backdrop)
    expect(new Set(backdrops).size).toBe(backdrops.length)
  })

  test("a pack not listed still gets one, the same each time", () => {
    expect(coverOf("some-new-pack")).toEqual(coverOf("some-new-pack"))
    expect(coverOf("some-new-pack").art).toBeNull()
  })

  test("ships drawn, with no cover picture asked for", () => {
    expect(CART_LABEL).toBe("drawn")
    for (const pack of JACKBOX_PACKS) expect(coverOf(pack.id).art).toBeNull()
  })

  test("titles are only ever turned a little", () => {
    for (const pack of JACKBOX_PACKS) {
      const { tilt, slant } = coverOf(pack.id)
      expect(Math.abs(tilt)).toBeLessThanOrEqual(8)
      expect(Math.abs(slant)).toBeLessThanOrEqual(12)
    }
  })
})

describe("numeralSet", () => {
  test("a label with no number is all title", () => {
    expect(numeralSet(null, 2, 20)).toEqual({ size: 0, titleScale: 1, beside: false })
  })

  test("a party pack has its number large beside a smaller title", () => {
    const one = numeralSet("7", 2, 20)
    expect(one.beside).toBe(true)
    expect(one.titleScale).toBeLessThan(1)
    const two = numeralSet("10", 2, 20)
    expect(two.size).toBeLessThan(one.size)
    expect(two.titleScale).toBeLessThan(one.titleScale)
  })

  test("a numbered game has its number under a title that leaves it room", () => {
    const set = numeralSet("3", 1, 30)
    expect(set.beside).toBe(false)
    expect(set.titleScale).toBe(0.5)
    expect(numeralSet("3", 1, 10).titleScale).toBe(1)
  })
})
