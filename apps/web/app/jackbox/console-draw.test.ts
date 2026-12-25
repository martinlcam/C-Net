import { describe, expect, test } from "bun:test"
import {
  aspectAt,
  at,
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
    let last = deckZ(0)
    for (let depth = 0; depth <= BODY.depth; depth += 2) {
      const z = deckZ(depth)
      expect(z).toBeGreaterThanOrEqual(last)
      last = z
    }
    expect(deckZ(BODY.depth)).toBe(BODY.height + BODY.rise)
  })

  test("the cartridge stands on the deck, clear of the block beside it", () => {
    expect(CART.left).toBeGreaterThan(0)
    expect(CART.left + CART.width).toBeLessThanOrEqual(BODY.deck)
    expect(CART.at + CART.depth).toBeLessThanOrEqual(BODY.depth)
  })
})
