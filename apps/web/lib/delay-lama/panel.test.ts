import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { monkFrameOffset } from "./monk-anim"
import {
  knobFrame,
  MONK,
  panelFitScale,
  panelScale,
  SLIDERS,
  sliderHandle,
  sliderTravel,
  springValue,
  xyFromPoint,
} from "./panel"
import { P } from "./params"
import { readRgbaPng } from "./png.test-util"

const slider = (id: number) => {
  const s = SLIDERS.find((x) => x.id === id)
  if (!s) throw new Error(`no slider ${id}`)
  return s
}

test("knob frames are the value's share of 59, rounded down", () => {
  expect([0, 0.5, 0.999, 1].map(knobFrame)).toEqual([0, 29, 58, 59])
})

test("slider handles sit where CSlider draws them", () => {
  const vowel = slider(P.Vowel)
  expect(sliderHandle(vowel, 1)).toEqual({ x: 86, y: 358 })
  expect(sliderHandle(vowel, 0)).toEqual({ x: 86, y: 358 + 79 })
  const delay = slider(P.Delay)
  expect(sliderHandle(delay, 0)).toEqual({ x: 102, y: 479 })
  expect(sliderHandle(delay, 1)).toEqual({ x: 102 + 135, y: 479 })
  expect(sliderTravel(slider(P.PitchBend))).toBe(165)
})

test("the XY pad reads pitch across and the vowel upwards", () => {
  expect(xyFromPoint(96, 442)).toEqual({ x: 0, y: 0 })
  expect(xyFromPoint(261, 362)).toEqual({ x: 1, y: 1 })
  expect(xyFromPoint(0, 1000)).toEqual({ x: 0, y: 0 })
})

test("the panel scales by whole numbers, and shrinks only when it must", () => {
  expect(panelScale(1200, 1200)).toBe(2)
  expect(panelScale(1200, 1200, 3)).toBe(2)
  expect(panelScale(800, 600)).toBe(1)
  expect(panelScale(300, 600)).toBeCloseTo(300 / 360)
  expect(panelScale(100, 600)).toBe(0.5)
})

test("on a phone the panel fills the width, unless the screen is too short or too narrow", () => {
  expect(panelFitScale(390, 820)).toBeCloseTo(390 / 360)
  expect(panelFitScale(328, 760)).toBeCloseTo(328 / 360)
  expect(panelFitScale(740, 336)).toBe(1)
  expect(panelFitScale(768, 1000)).toBeCloseTo(1000 / 510)
  expect(panelFitScale(2000, 2000)).toBe(2)
  expect(panelFitScale(100, 600)).toBe(0.5)
})

describe("the monk over the classic background", () => {
  const theme = join(import.meta.dir, "../../public/delay-lama/themes/classic")
  const bg = readRgbaPng(join(theme, "background.png"))
  const strip = readRgbaPng(join(theme, "monk-strip.png"))
  const bgAt = (x: number, y: number, c: number) => bg.data[(y * bg.width + x) * 4 + c]
  const stripAt = (frame: number, x: number, y: number, c: number) => {
    const o = monkFrameOffset(frame)
    return strip.data[((o.y + y) * strip.width + o.x + x) * 4 + c]
  }

  test("sits where his frames meet the background seamlessly", () => {
    // the mean difference along each frame's three-pixel border, drawn at (ox, oy)
    const seam = (frame: number, ox: number, oy: number) => {
      let d = 0
      let n = 0
      for (let y = 0; y < MONK.h; y++)
        for (let x = 0; x < MONK.w; x++) {
          if (x > 2 && x < MONK.w - 3 && y > 2 && y < MONK.h - 3) continue
          for (let c = 0; c < 3; c++)
            d += Math.abs(stripAt(frame, x, y, c) - bgAt(ox + x, oy + y, c))
          n++
        }
      return d / n / 3
    }
    for (const frame of [0, 2, 5, 18, 29]) {
      const here = seam(frame, MONK.x, MONK.y)
      expect(here).toBeLessThan(6)
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ])
        expect(seam(frame, MONK.x + dx, MONK.y + dy)).toBeGreaterThan(here * 2)
    }
  })

  test("covers the yellow box with opaque pixels in every frame", () => {
    // the box: the pale yellow region around (80, 200), found by flood fill
    const yellow = (x: number, y: number) =>
      Math.abs(bgAt(x, y, 0) - 252) + Math.abs(bgAt(x, y, 1) - 249) + Math.abs(bgAt(x, y, 2) - 98) <
      40
    const seen = new Set<number>()
    const todo = [[80, 200]]
    while (todo.length > 0) {
      const [x, y] = todo.pop() as number[]
      const k = y * bg.width + x
      if (x < 0 || y < 0 || x >= bg.width || y >= bg.height || seen.has(k) || !yellow(x, y))
        continue
      seen.add(k)
      todo.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
    }
    expect(seen.size).toBeGreaterThan(10000)
    for (let frame = 0; frame < 30; frame++)
      for (const k of seen) {
        const x = (k % bg.width) - MONK.x
        const y = Math.floor(k / bg.width) - MONK.y
        expect(x >= 0 && y >= 0 && x < MONK.w && y < MONK.h).toBe(true)
        if (stripAt(frame, x, y, 3) !== 255) throw new Error(`frame ${frame} shows the box`)
      }
  })
})

test("the pitch bend springs home with a cubic ease-out over 180 ms", () => {
  expect(springValue(1, 0)).toBe(1)
  expect(springValue(1, 90)).toBeCloseTo(0.5 + 0.5 * 0.125)
  expect(springValue(0, 180)).toBe(0.5)
  expect(springValue(0, 500)).toBe(0.5)
})
