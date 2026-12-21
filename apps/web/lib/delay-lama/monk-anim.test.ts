import { expect, test } from "bun:test"
import {
  MONK_IDLE_START,
  type MonkIdle,
  monkFrameOffset,
  monkIdleTick,
  monkVowelFrame,
} from "./monk-anim"

const run = (ticks: number) => {
  const frames: number[] = []
  let s: MonkIdle = MONK_IDLE_START
  for (let i = 0; i < ticks; i++) {
    s = monkIdleTick(s)
    frames.push(s.frame)
  }
  return frames
}

test("the idle monk holds frame 5 and blinks twice, as monk_view.cpp does", () => {
  const f = run(47)
  const blinks = f.flatMap((frame, i) => (frame === 2 ? [i + 1] : []))
  expect(blinks).toEqual([14, 15, 16, 31, 32, 33])
  expect(f.filter((x) => x !== 2).every((x) => x === 5)).toBe(true)
})

test("after 48 ticks he looks about, a step every two ticks, and loops", () => {
  const f = run(48 + 48 + 2)
  expect(f[47]).toBe(5)
  const shuffle = f.slice(47)
  const steps = shuffle.filter((_, i) => i % 2 === 0)
  expect(steps.slice(0, 24)).toEqual([
    5, 3, 4, 3, 2, 1, 0, 1, 5, 3, 4, 3, 5, 1, 0, 1, 2, 3, 4, 3, 5, 1, 0, 1,
  ])
  expect(steps[24]).toBe(5)
})

test("a sounding note shows the vowel across frames 6 to 29", () => {
  expect(monkVowelFrame(0)).toBe(6)
  expect(monkVowelFrame(1)).toBe(29)
  expect(monkVowelFrame(0.5)).toBe(18)
  expect(monkVowelFrame(-1)).toBe(6)
  expect(monkVowelFrame(2)).toBe(29)
})

test("frames lie in columns of six, 314 px apart", () => {
  expect(monkFrameOffset(0)).toEqual({ x: 0, y: 0 })
  expect(monkFrameOffset(5)).toEqual({ x: 0, y: 5 * 311 })
  expect(monkFrameOffset(6)).toEqual({ x: 314, y: 0 })
  expect(monkFrameOffset(29)).toEqual({ x: 4 * 314, y: 5 * 311 })
})
