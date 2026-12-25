import { describe, expect, test } from "bun:test"
import {
  aspectAt,
  at,
  BLOCK,
  BODY,
  CART,
  CART_ASPECT,
  CART_BACK,
  CART_DROP,
  CART_HUNG,
  cartLabel,
  deckZ,
  LABEL_TITLE,
  roundedPath,
  SLOT_Y,
  turnAt,
} from "./console-draw"

describe("the picture's measures", () => {
  test("a point goes right and up as it goes back, and up as it rises", () => {
    expect(at(0, 0, 0)).toEqual([BODY.left, BODY.bottom])
    const [x, y] = at(10, 10, 10)
    expect(x).toBeGreaterThan(BODY.left + 10)
    expect(y).toBeLessThan(BODY.bottom - 10)
  })

  test("the cartridge hangs clear of the slot, whole and inside the picture", () => {
    expect(CART_HUNG.y + CART.height).toBeLessThan(SLOT_Y)
    expect(CART_HUNG.y - CART_BACK.y).toBeGreaterThan(0)
    expect(CART_HUNG.x).toBeGreaterThan(BODY.left)
    expect(CART_HUNG.x + CART.width + CART_BACK.x).toBeLessThan(BODY.left + BODY.width)
  })

  test("it goes further in with each step, and a fault leaves it half out", () => {
    expect(CART_DROP.fault).toBeLessThan(CART_DROP.seating)
    expect(CART_DROP.seating).toBeLessThan(CART_DROP.home)
    // Home, its foot is in the slot and most of it still shows.
    expect(CART_HUNG.y + CART.height + CART_DROP.home).toBeGreaterThan(SLOT_Y)
    expect(CART_DROP.home).toBeLessThan(CART.height / 2)
  })
})

describe("roundedPath", () => {
  test("is closed, with one curve a corner", () => {
    const path = roundedPath(
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ],
      2
    )
    expect(path.startsWith("M")).toBe(true)
    expect(path.endsWith("Z")).toBe(true)
    expect(path.match(/Q/g)?.length).toBe(4)
  })

  test("a corner is never rounded by more than half its shorter side", () => {
    const path = roundedPath(
      [
        [0, 0],
        [4, 0],
        [4, 4],
        [0, 4],
      ],
      50
    )
    const numbers = (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...numbers)).toBeLessThanOrEqual(4)
  })

  test("a list gives each corner its own radius, and leaves the rest sharp", () => {
    const square: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]
    const path = roundedPath(square, [2, 0])
    // The first corner is cut back by 2 along both sides; the others start and end on the point.
    expect(path.startsWith("M0 2 Q0 0 2 0")).toBe(true)
    expect(path).toContain("L10 0 Q10 0 10 0")
    expect(path).toContain("L10 10 Q10 10 10 10")
    expect(path).toContain("L0 10 Q0 10 0 10")
  })

  test("less than a shape is nothing", () => {
    expect(
      roundedPath(
        [
          [0, 0],
          [1, 1],
        ],
        1
      )
    ).toBe("")
  })
})

describe("cartLabel", () => {
  test("sets a word a line, in capitals", () => {
    const lines = cartLabel({ main: "Party Pack", sub: "" })
    expect(lines.map((line) => line.text)).toEqual(["PARTY", "PACK"])
    expect(lines.every((line) => !line.small)).toBe(true)
  })

  test("the words after the first share a line when there are many", () => {
    const lines = cartLabel({ main: "Trivia Murder Party", sub: "" })
    expect(lines.map((line) => line.text)).toEqual(["TRIVIA", "MURDER PARTY"])
  })

  test("a subtitle is a small line under the title", () => {
    const lines = cartLabel({ main: "Quiplash", sub: "InterLASHional" })
    const last = lines[lines.length - 1]
    expect(last).toMatchObject({ text: "INTERLASHIONAL", small: true })
    expect(last.size).toBeLessThan(lines[0].size)
  })

  test("every line fits the title area", () => {
    for (const main of ["Fibbage", "Party Pack", "Trivia Murder Party", "Survey Scramble"]) {
      const lines = cartLabel({ main, sub: "InterLASHional" })
      let before = 0
      for (const line of lines) {
        expect(line.size).toBeGreaterThan(0)
        expect(line.y).toBeGreaterThan(before)
        expect(line.y).toBeLessThanOrEqual(LABEL_TITLE.height + 0.01)
        before = line.y
      }
    }
  })
})

describe("the box turning into the cartridge in the air", () => {
  test("is wholly one or the other at each end", () => {
    expect(turnAt(0, 1, 0)).toBe(0)
    expect(turnAt(0, 1, 1)).toBe(1)
    expect(turnAt(1, 0, 0)).toBe(1)
    expect(turnAt(1, 0, 1)).toBe(0)
    expect(turnAt(0, 0, 0.5)).toBe(0)
  })

  test("turns one way only, through the middle of the flight", () => {
    let before = 0
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const turn = turnAt(0, 1, t)
      expect(turn).toBeGreaterThanOrEqual(before)
      before = turn
    }
    expect(turnAt(0, 1, 0.45)).toBeCloseTo(0.5, 5)
  })

  test("its shape goes from the box's to the cartridge's", () => {
    expect(aspectAt(0.2, 0)).toBe(0.2)
    expect(aspectAt(0.2, 1)).toBeCloseTo(CART_ASPECT, 10)
    expect(aspectAt(0.2, 0.5)).toBeCloseTo((0.2 + CART_ASPECT) / 2, 10)
  })
})

describe("the machine's measurements", () => {
  test("the deck is flat at the front and rises, never falls, to the slot", () => {
    expect(deckZ(0)).toBe(BODY.height)
    expect(deckZ(BODY.step)).toBe(BODY.height)
    let last = deckZ(0)
    for (let depth = 0; depth <= BODY.depth; depth += 2) {
      const z = deckZ(depth)
      expect(z).toBeGreaterThanOrEqual(last)
      last = z
    }
    expect(deckZ(BODY.step + BODY.sweep)).toBe(BODY.height + BODY.rise)
    expect(deckZ(BODY.depth)).toBe(BODY.height + BODY.rise)
  })

  test("the sweep leaves the flat gently and ends steep, as a quarter round does", () => {
    const start = deckZ(BODY.step + 1) - deckZ(BODY.step)
    const end = deckZ(BODY.step + BODY.sweep) - deckZ(BODY.step + BODY.sweep - 1)
    expect(start).toBeLessThan(0.2)
    expect(end).toBeGreaterThan(start * 10)
  })

  test("the cartridge stands on the deck, in its middle, clear of the block beside it", () => {
    expect(CART.left).toBeGreaterThan(0)
    expect(CART.left + CART.width).toBeLessThanOrEqual(BODY.deck)
    expect(CART.left * 2 + CART.width).toBeCloseTo(BODY.deck, 10)
    expect(CART.at).toBeGreaterThanOrEqual(BODY.step + BODY.sweep)
    expect(CART.at + CART.depth).toBeLessThanOrEqual(BODY.depth)
  })

  test("it is a compact box, not a slab: about as deep as wide, the cartridge near half of it", () => {
    const [left, front] = at(0, 0, 0)
    const [right, back] = at(BODY.width, BODY.depth, BODY.height + BODY.rise)
    const wide = right - left
    const tall = front - back + CART.height - CART.sunk
    expect(wide / tall).toBeGreaterThan(0.8)
    expect(wide / tall).toBeLessThan(1.25)
    expect(CART.width / BODY.width).toBeGreaterThan(0.4)
    expect(left).toBeGreaterThan(0)
    expect(right).toBeLessThan(320)
    // Centred in the picture, to within a few units.
    expect(Math.abs((left + right) / 2 - 160)).toBeLessThan(4)
  })

  test("the block is lower than the deck all the way, and steps up where the sweep ends", () => {
    expect(BLOCK.low).toBeLessThan(BODY.height)
    expect(BLOCK.high).toBeLessThan(BODY.height + BODY.rise)
    expect(BLOCK.high).toBeGreaterThan(BLOCK.low)
    expect(BLOCK.step).toBe(BODY.step + BODY.sweep)
    expect(BODY.deck).toBeLessThan(BODY.width)
  })
})
