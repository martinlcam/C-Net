import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { JACKBOX_PACKS } from "@cnet/core/jackbox/packs"
import { boxLook } from "./bookcase-layout"
import { BOX_FACE, boxFaceOf, TRACED_IDS } from "./box-face"

const PUBLIC = join(import.meta.dir, "../../public")
/* Every box with its game's own Steam art; Quiplash 3 is sold only inside Party Pack 7. */
const TRACED = [
  ...Array.from({ length: 12 }, (_, i) => `pp${i + 1}`),
  "party-starter",
  "naughty",
  "survey-scramble",
  "quiplash",
  "quiplash2",
  "drawful2",
]

const svgOf = (art: string) => readFileSync(join(PUBLIC, art), "utf8")

describe("boxFaceOf", () => {
  test("ships with traced faces, for every box with its own art and no other", () => {
    expect(BOX_FACE).toBe("traced")
    expect([...TRACED_IDS].sort()).toEqual([...TRACED].sort())
    for (const pack of JACKBOX_PACKS) {
      const face = boxFaceOf(pack.id)
      if (TRACED.includes(pack.id)) {
        expect(face?.art).toBe(`/jackbox/boxes/${pack.id}.svg`)
        expect(boxLook(pack).face).toEqual(face)
      } else {
        expect(face).toBeNull()
        expect(boxLook(pack).face).toBeNull()
      }
    }
  })

  test("drawn fetches nothing", () => {
    for (const id of TRACED) expect(boxFaceOf(id, "drawn")).toBeNull()
  })

  test("a box keeps its size, whichever face it wears", () => {
    // The traces were cut to these sizes; a change to the seeded look would crop them.
    const sizes = TRACED.map((id) => {
      const pack = JACKBOX_PACKS.find((p) => p.id === id)
      if (!pack) throw new Error(`no ${id}`)
      const { width, height } = boxLook(pack)
      return [width, height]
    })
    expect(sizes).toEqual([
      [16.5, 81.4],
      [18.4, 78.2],
      [19, 82.7],
      [16.3, 73.5],
      [16.3, 75.8],
      [16.3, 79.4],
      [18.2, 71.7],
      [17.2, 80.7],
      [18, 85.2],
      [17, 82.7],
      [17.4, 82],
      [18.3, 77.1],
      [19.7, 84.3],
      [15.9, 78.8],
      [15.8, 74],
      [15.7, 85.9],
      [17.5, 72.8],
      [18.2, 76],
    ])
  })

  test("each trace is there, a plain picture, and cut to its box's whole face", () => {
    for (const pack of JACKBOX_PACKS) {
      const face = boxFaceOf(pack.id)
      if (!face) continue
      const svg = svgOf(face.art)
      // Only filled paths: no script, link, image or style a picture could carry.
      expect(svg).not.toMatch(/<(?!\/?(svg|path)\b)/)
      expect(svg).not.toMatch(/\bon\w+=|href|url\(/i)
      expect(svg.length).toBeLessThan(110_000)
      const box = /viewBox="0 0 (\d+) (\d+)"/.exec(svg)
      if (!box) throw new Error(`${pack.id}: no viewBox`)
      const look = boxLook(pack)
      const want = look.width / (look.height * (1 - look.top / 100))
      expect(Math.abs(Number(box[1]) / Number(box[2]) / want - 1)).toBeLessThan(0.02)
    }
  })

  test("a traced box has no cap, foot or badge: its logo says which game it is", () => {
    for (const id of TRACED) {
      expect(Object.keys(boxFaceOf(id) ?? {}).sort()).toEqual(["art", "bg"])
    }
  })
})
