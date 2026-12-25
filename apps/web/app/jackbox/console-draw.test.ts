import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  across,
  aspectAt,
  CART_ASPECT,
  CART_BOX,
  CART_DROP,
  CART_OWN,
  CART_RISE,
  CART_SUNK,
  CART_VIEW,
  COVER_SIZE,
  cartTint,
  down,
  EJECT_KEY,
  FRONT_CLIP,
  KEY_TRAVEL,
  keyHit,
  LABEL,
  labelMatrix,
  onLabel,
  PLAY_KEY,
  SHEET,
  slotLine,
  turnAt,
  unitOn,
  VIEW,
} from "./console-draw"

const sheet = readFileSync(join(import.meta.dir, "../../public", SHEET), "utf8")

/** Relative luminance, near enough to order colours by how light they are. */
function light(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

describe("the traced sheet", () => {
  test("has every layer the page puts up, by id", () => {
    for (const id of [
      "base",
      "cart",
      "eject-seat",
      "eject-top",
      "play-seat",
      "play-top",
      "slot-a",
      "slot-b",
      "window",
    ]) {
      expect(sheet).toContain(`<g id="${id}">`)
    }
    expect(sheet).toContain('viewBox="0 0 740 740"')
  })

  test("is small enough to be fetched with the page", () => {
    expect(sheet.length).toBeLessThan(150_000)
  })

  test("is flat colour and paths only: no gradient, filter, stroke or picture", () => {
    expect(sheet).not.toMatch(/<(linearGradient|radialGradient|filter|image|script|style)\b/)
    expect(sheet).not.toMatch(/stroke|opacity|url\(/)
  })

  test("the cartridge's four plastics can be tinted, and are the picture's own otherwise", () => {
    const cart = sheet.slice(sheet.indexOf('<g id="cart">'), sheet.indexOf('<g id="eject-seat">'))
    for (const [name, own] of Object.entries(CART_OWN)) {
      expect(cart).toContain(`fill:var(--jbx-${name},${own})`)
    }
    // Nothing else in the picture takes a pack's colour.
    expect(sheet.replace(cart, "")).not.toContain("var(")
  })

  test("the lights carry no colour of their own: the page gives them one", () => {
    const lights = sheet.slice(sheet.indexOf('<g id="slot-a">'))
    expect(lights).not.toContain("fill")
  })
})

describe("the picture's measures", () => {
  test("the view holds the cartridge where it hangs, and the whole console", () => {
    expect(CART_VIEW.y - CART_RISE).toBeGreaterThan(VIEW.y)
    expect(CART_VIEW.x).toBeGreaterThan(VIEW.x)
    expect(CART_VIEW.x + CART_VIEW.width).toBeLessThan(VIEW.x + VIEW.width)
    expect(CART_VIEW.y + CART_VIEW.height).toBeLessThan(VIEW.y + VIEW.height)
    expect(CART_ASPECT).toBeCloseTo(CART_VIEW.width / CART_VIEW.height, 6)
  })

  test("the cartridge's element is where it hangs, in shares of the view", () => {
    expect(CART_BOX.left).toBe(across(CART_VIEW.x))
    expect(CART_BOX.top).toBe(down(CART_VIEW.y - CART_RISE))
    expect(Number.parseFloat(CART_BOX.width)).toBeCloseTo((CART_VIEW.width / VIEW.width) * 100, 3)
    expect(Number.parseFloat(CART_BOX.height)).toBeCloseTo(
      (CART_VIEW.height / VIEW.height) * 100,
      3
    )
    expect(across(VIEW.x)).toBe("0%")
    expect(down(VIEW.y + VIEW.height)).toBe("100%")
  })

  test("it goes further in with each step, and a fault leaves it part out", () => {
    expect(CART_DROP.fault).toBeLessThan(CART_DROP.seating)
    expect(CART_DROP.seating).toBeLessThan(CART_DROP.home)
    // Home is the picture itself: the cartridge exactly where it was traced.
    expect(CART_DROP.home).toBe(CART_RISE)
  })

  test("hung, its foot is clear of the slot; home, its foot is under the slot's wall", () => {
    const foot = CART_VIEW.y + CART_VIEW.height
    expect(CART_RISE).toBeGreaterThan(CART_SUNK)
    // The foot follows the slot's line, CART_SUNK under it, so it is deepest at the corner.
    const corner = FRONT_CLIP[1]
    expect(foot).toBeGreaterThan(slotLine(corner[0]))
    expect(foot - CART_RISE).toBeLessThan(slotLine(corner[0]) + 1)
    expect(foot - slotLine(corner[0])).toBeLessThanOrEqual(CART_SUNK + 16)
  })

  test("the slot's wall runs down to its corner and the block's top up from there", () => {
    const [a, corner, b] = FRONT_CLIP
    expect(slotLine(a[0])).toBeCloseTo(a[1], 6)
    expect(slotLine(corner[0])).toBeCloseTo(corner[1], 6)
    expect(slotLine(b[0])).toBeCloseTo(b[1], 6)
    expect(slotLine(400)).toBeLessThan(corner[1])
    expect(slotLine(520)).toBeLessThan(corner[1])
    // What is in front reaches the bottom of the picture on both sides.
    expect(FRONT_CLIP.at(-1)).toEqual([a[0], 750])
  })
})

describe("the label", () => {
  test("a cover's corners land on the label's corners", () => {
    const m = /^matrix\(([^)]+)\)$/.exec(labelMatrix())
    expect(m).not.toBeNull()
    const [a, b, c, d, e, f] = (m?.[1] ?? "").split(" ").map(Number)
    const put = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f]
    const corners: [number, number][] = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]
    for (const [u, v] of corners) {
      const [x, y] = put(u * COVER_SIZE.width, v * COVER_SIZE.height)
      const [lx, ly] = onLabel(u, v)
      expect(x).toBeCloseTo(lx, 1)
      expect(y).toBeCloseTo(ly, 1)
    }
    // Upright edges stay upright: the label is sheared, not turned.
    expect(c).toBe(0)
  })

  test("a picture of another size is laid on the same label", () => {
    expect(labelMatrix({ width: 960, height: 920 })).not.toBe(labelMatrix())
    expect(labelMatrix({ width: 480, height: 460 })).toBe(labelMatrix())
  })

  test("the label is inside the cartridge, and falls to the right as the picture does", () => {
    const [x0, y0] = onLabel(0, 0)
    const [x1, y1] = onLabel(1, 1)
    expect(x0).toBeGreaterThan(CART_VIEW.x)
    expect(y0).toBeGreaterThan(CART_VIEW.y)
    expect(x1).toBeLessThan(CART_VIEW.x + CART_VIEW.width)
    expect(y1).toBeLessThan(CART_VIEW.y + CART_VIEW.height)
    expect(onLabel(1, 0)[1] - y0).toBeCloseTo(LABEL.width * LABEL.slope, 3)
  })
})

describe("the two keys", () => {
  test("each button is its key's box, a thumb wide at least", () => {
    const eject = keyHit("eject")
    const play = keyHit("play")
    expect(eject.width).toBe("max(44px, calc(var(--u) * 49))")
    expect(eject.height).toBe("max(44px, calc(var(--u) * 42.5))")
    expect(play.width).toStartWith("max(44px, ")
    expect(keyHit("play", 48).height).toStartWith("max(48px, ")
  })

  test("they grow away from each other, so they never overlap", () => {
    const eject = keyHit("eject")
    const play = keyHit("play")
    // Eject is held by its right edge and play by its left, and eject's is left of play's.
    expect(eject.left).toBeUndefined()
    expect(play.right).toBeUndefined()
    const right = VIEW.x + VIEW.width - Number(/\* ([\d.]+)\)/.exec(eject.right)?.[1])
    const left = VIEW.x + Number(/\* ([\d.]+)\)/.exec(play.left)?.[1])
    expect(right).toBeCloseTo(EJECT_KEY.box[2], 3)
    expect(left).toBeCloseTo(PLAY_KEY.box[0], 3)
    expect(right).toBeLessThan(left)
  })

  test("each key's top is inside its box, and goes down less than its side is tall", () => {
    for (const key of [EJECT_KEY, PLAY_KEY]) {
      expect(key.x).toBeGreaterThan(key.box[0])
      expect(key.x).toBeLessThan(key.box[2])
      expect(key.y).toBeGreaterThan(key.box[1])
      expect(key.y).toBeLessThan(key.box[3])
    }
    expect(KEY_TRAVEL).toBeGreaterThan(0)
    expect(KEY_TRAVEL).toBeLessThan(8)
  })
})

describe("the picture on a screen", () => {
  test("is as large as fits: by height on a wide screen, by width on a tall one", () => {
    expect(unitOn(1280, 720)).toBeCloseTo(720 / VIEW.height, 6)
    expect(unitOn(390, 844)).toBeCloseTo(390 / VIEW.width, 6)
    expect(unitOn(VIEW.width, VIEW.height)).toBe(1)
  })
})

describe("a pack's cartridge colours", () => {
  test("keep the picture's order of light and dark, whatever the pack's colour", () => {
    expect(light(CART_OWN.face)).toBeGreaterThan(light(CART_OWN.top))
    expect(light(CART_OWN.top)).toBeGreaterThan(light(CART_OWN.side))
    for (const shell of ["#e8152f", "#17171b", "#52e0c4", "#f777c8", "#d9d4c8", "#000000"]) {
      const tint = cartTint(shell, "#ffe873")
      expect(light(tint.face)).toBeGreaterThan(light(tint.top))
      expect(light(tint.top)).toBeGreaterThan(light(tint.side))
      expect(tint.ring).toBe("#ffe873")
      for (const c of Object.values(tint)) expect(c).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  test("a colour that cannot be read leaves the picture's own", () => {
    expect(cartTint(null, null)).toEqual(CART_OWN)
    expect(cartTint("teal", undefined)).toEqual(CART_OWN)
    expect(cartTint(undefined, "#abc").ring).toBe("#aabbcc")
    expect(cartTint("#4a9ae8", "nope").ring).toBe(CART_OWN.ring)
    expect(cartTint("4a9ae8", null).top).not.toBe(CART_OWN.top)
  })
})

describe("the box in the air", () => {
  test("is the box at one end and the cartridge at the other, turning in between", () => {
    expect(turnAt(0, 1, 0)).toBe(0)
    expect(turnAt(0, 1, 0.1)).toBe(0)
    expect(turnAt(0, 1, 1)).toBe(1)
    expect(turnAt(0, 1, 0.9)).toBe(1)
    expect(turnAt(1, 0, 0)).toBe(1)
    expect(turnAt(1, 0, 1)).toBe(0)
    const mid = turnAt(0, 1, 0.45)
    expect(mid).toBeGreaterThan(0.2)
    expect(mid).toBeLessThan(0.8)
  })

  test("is as wide as the box, then as the cartridge", () => {
    expect(aspectAt(0.3, 0)).toBe(0.3)
    expect(aspectAt(0.3, 1)).toBeCloseTo(CART_ASPECT, 6)
    expect(aspectAt(0.3, 0.5)).toBeCloseTo((0.3 + CART_ASPECT) / 2, 6)
  })
})
