import { describe, expect, test } from "bun:test"
import { existsSync, statSync } from "node:fs"
import { join } from "node:path"
import { JACKBOX_PACKS } from "@cnet/core/jackbox/packs"
import { CART_LABEL, coverOf, labelShown, numeralSet, PICTURED_IDS } from "./cart-cover"

const COVERS_DIR = join(import.meta.dir, "../../public/jackbox/covers")
const PARTY_PACKS = Array.from({ length: 11 }, (_, i) => `pp${i + 1}`)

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

  test("ships with the real covers, for party packs 1 to 11 and no other", () => {
    expect(CART_LABEL).toBe("cover")
    expect([...PICTURED_IDS].sort()).toEqual([...PARTY_PACKS].sort())
    for (const id of PARTY_PACKS) {
      const cover = coverOf(id)
      expect(cover.art).toBe(`/jackbox/covers/${id}.webp`)
      expect(cover.shell).toMatch(/^#[0-9a-f]{6}$/)
      expect(cover.ring).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  test("every other pack on the shelf has no picture and stays drawn", () => {
    const others = JACKBOX_PACKS.filter((pack) => !PARTY_PACKS.includes(pack.id))
    expect(others.map((pack) => pack.id)).toContain("pp12")
    for (const pack of others) {
      const cover = coverOf(pack.id)
      expect(cover).toMatchObject({ art: null, shell: null, ring: null })
      for (const state of ["none", "pending", "ready", "failed"] as const) {
        expect(labelShown(cover, state)).toBe("drawn")
      }
    }
  })

  test("every picture named is in the repository, small, and no stray one is", () => {
    for (const id of PICTURED_IDS) {
      const file = join(COVERS_DIR, `${id}.webp`)
      expect(existsSync(file)).toBe(true)
      expect(statSync(file).size).toBeLessThan(60_000)
    }
    for (const pack of JACKBOX_PACKS) {
      if (PICTURED_IDS.includes(pack.id)) continue
      expect(existsSync(join(COVERS_DIR, `${pack.id}.webp`))).toBe(false)
    }
  })

  test("the cartridges with a picture are told apart by their plastic too", () => {
    const shells = PARTY_PACKS.map((id) => coverOf(id).shell)
    expect(new Set(shells).size).toBe(shells.length)
  })

  test("titles are only ever turned a little", () => {
    for (const pack of JACKBOX_PACKS) {
      const { tilt, slant } = coverOf(pack.id)
      expect(Math.abs(tilt)).toBeLessThanOrEqual(8)
      expect(Math.abs(slant)).toBeLessThanOrEqual(12)
    }
  })
})

describe("labelShown", () => {
  const pictured = coverOf("pp7")

  test("the picture once it is here", () => {
    expect(labelShown(pictured, "ready")).toBe("picture")
  })

  test("blank while the picture is on its way, never the drawn label first", () => {
    expect(labelShown(pictured, "pending")).toBe("blank")
  })

  test("the drawn label when the picture fails to load or was never asked for", () => {
    expect(labelShown(pictured, "failed")).toBe("drawn")
    expect(labelShown(pictured, "none")).toBe("drawn")
  })

  test("the drawn label for a pack with no picture, whatever is said of it", () => {
    expect(labelShown({ art: null }, "ready")).toBe("drawn")
    expect(labelShown(coverOf("some-new-pack"), "ready")).toBe("drawn")
  })

  test("the switch set to drawn draws every label", () => {
    expect(labelShown(pictured, "ready", "drawn")).toBe("drawn")
    expect(labelShown(pictured, "pending", "drawn")).toBe("drawn")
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
