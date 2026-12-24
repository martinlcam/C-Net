import { describe, expect, test } from "bun:test"
import { JACKBOX_PACKS } from "@cnet/core/jackbox/packs"
import { boxLook, contrast, cubbyCount, layoutShelf, spineWords } from "./bookcase-layout"

const ids = (packs: { pack: { id: string } }[]) => packs.map((p) => p.pack.id)

describe("the drawn shelf", () => {
  test("a box looks the same every time it is drawn", () => {
    for (const pack of JACKBOX_PACKS) expect(boxLook(pack)).toEqual(boxLook(pack))
    expect(layoutShelf(JACKBOX_PACKS, "pp3")).toEqual(layoutShelf(JACKBOX_PACKS, "pp3"))
  })

  test("every pack is on the shelf once, in catalogue order", () => {
    const cubbies = layoutShelf(JACKBOX_PACKS, null)
    const placed = cubbies.flatMap((c) => [...ids(c.standing), ...ids(c.lying)])
    expect(placed).toEqual(JACKBOX_PACKS.map((p) => p.id))
  })

  test("cubbies come in pairs, so two columns leave no hole", () => {
    expect(cubbyCount(19)).toBe(4)
    expect(cubbyCount(11)).toBe(4)
    expect(cubbyCount(8)).toBe(2)
    expect(cubbyCount(3)).toBe(1)
    expect(cubbyCount(0)).toBe(1)
  })

  test("the loaded pack leaves a gap and its neighbours lean into it", () => {
    const cubby = layoutShelf(JACKBOX_PACKS, "pp3")[0]
    const at = cubby.standing.findIndex((p) => p.pack.id === "pp3")
    expect(cubby.standing[at].pose).toBe("gap")
    expect(cubby.standing[at - 1].lean).toBeGreaterThan(0)
    expect(cubby.standing[at - 1].pivot).toBe("right")
    expect(cubby.standing[at + 1].lean).toBeLessThan(0)
    expect(cubby.standing[at + 1].pivot).toBe("left")
  })

  test("a loaded box lying down leaves the shelf entirely", () => {
    const lying = layoutShelf(JACKBOX_PACKS, null).flatMap((c) => c.lying)
    expect(lying.length).toBeGreaterThan(0)
    const id = lying[0].pack.id
    const after = layoutShelf(JACKBOX_PACKS, id).flatMap((c) => [...c.standing, ...c.lying])
    expect(after.some((p) => p.pack.id === id)).toBe(false)
  })

  test("a lying box in the air keeps its place in the stack, as a gap", () => {
    const lying = layoutShelf(JACKBOX_PACKS, null).flatMap((c) => c.lying)
    const id = lying[0].pack.id
    const during = layoutShelf(JACKBOX_PACKS, id, id).flatMap((c) => c.lying)
    expect(during.map((p) => p.pack.id)).toEqual(lying.map((p) => p.pack.id))
    expect(during.find((p) => p.pack.id === id)?.pose).toBe("gap")
    expect(during.filter((p) => p.pack.id !== id).every((p) => p.pose === "lie")).toBe(true)
    // Another box in the air does not hold this one's place.
    const other = layoutShelf(JACKBOX_PACKS, id, "pp1").flatMap((c) => c.lying)
    expect(other.some((p) => p.pack.id === id)).toBe(false)
  })

  test("no box leans further than it could", () => {
    for (const loaded of [null, ...JACKBOX_PACKS.map((p) => p.id)]) {
      for (const cubby of layoutShelf(JACKBOX_PACKS, loaded)) {
        for (const p of cubby.standing) expect(Math.abs(p.lean)).toBeLessThan(37)
      }
    }
  })

  test("a box's badge can be read against its foot", () => {
    for (const pack of JACKBOX_PACKS) {
      const look = boxLook(pack)
      expect(contrast(look.badgeBg, look.foot)).toBeGreaterThanOrEqual(3)
      expect(contrast(look.badgeBg, look.badgeInk)).toBeGreaterThanOrEqual(3)
    }
  })

  test("spine words split the number out of the title", () => {
    const q2 = JACKBOX_PACKS.find((p) => p.id === "quiplash2")
    const naughty = JACKBOX_PACKS.find((p) => p.id === "naughty")
    if (!q2 || !naughty) throw new Error("catalogue changed")
    expect(spineWords(q2)).toEqual({
      main: "Quiplash",
      sub: "InterLASHional",
      numeral: "2",
      badge: "2",
    })
    expect(spineWords(naughty)).toEqual({
      main: "Naughty Pack",
      sub: null,
      numeral: null,
      badge: "NP",
    })
    expect(spineWords(naughty, true).sub).toBe("PACK")
  })
})
