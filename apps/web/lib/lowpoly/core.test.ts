import { describe, expect, it } from "bun:test"
import {
  buildMask,
  densify,
  grade,
  mulberry32,
  pointInPoly,
  polyArea,
  simplifyClosed,
  traceContour,
} from "./core"

function square(w: number, h: number, x0: number, y0: number, x1: number, y1: number) {
  const a = new Uint8Array(w * h)
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * w + x] = 255
  return a
}

describe("buildMask", () => {
  it("keeps only the largest blob and fills its holes", () => {
    const w = 40
    const h = 40
    const a = square(w, h, 5, 5, 30, 30)
    for (let y = 14; y < 20; y++) for (let x = 14; x < 20; x++) a[y * w + x] = 0 // a hole
    a[38 * w + 38] = 255 // a stray speck
    const m = buildMask(a, w, h, 0)
    expect(m[16 * w + 16]).toBe(1)
    expect(m[38 * w + 38]).toBe(0)
  })
})

describe("outline", () => {
  it("traces a square and simplifies it to its four corners", () => {
    const w = 30
    const h = 30
    const m = buildMask(square(w, h, 5, 5, 25, 25), w, h, 0)
    const ring = traceContour(m, w, h)
    expect(ring.length).toBeGreaterThan(40)
    const poly = simplifyClosed(ring, 1)
    expect(poly).toHaveLength(4)
    expect(Math.abs(polyArea(poly))).toBeCloseTo(19 * 19, 0)
    expect(pointInPoly(15, 15, poly)).toBe(true)
    expect(pointInPoly(2, 2, poly)).toBe(false)
  })

  it("adds points along long edges", () => {
    expect(
      densify(
        [
          [0, 0],
          [10, 0],
        ],
        3
      )
    ).toHaveLength(8)
  })
})

describe("colour and randomness", () => {
  it("grades within 0..255 and leaves a neutral grey alone at defaults", () => {
    expect(grade([128, 128, 128], 1, 1, 0)).toEqual([128, 128, 128])
    expect(grade([250, 250, 250], 1.5, 1.6, 40)).toEqual([255, 255, 255])
  })

  it("repeats the same numbers for the same seed", () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })
})
