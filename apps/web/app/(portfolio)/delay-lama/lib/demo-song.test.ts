import { describe, expect, test } from "bun:test"
import { HIGH_NOTE, LOW_NOTE, normalizeSong, totalSteps } from "@/lib/delay-lama/song"
import { DEMO_SONG, isDemo } from "./demo-song"

describe("the demo pattern", () => {
  test("fits the roll as it is: the roll's mending leaves it alone", () => {
    expect(normalizeSong(DEMO_SONG)).toEqual(DEMO_SONG)
    for (const n of DEMO_SONG.notes) {
      expect(n.note).toBeGreaterThanOrEqual(LOW_NOTE)
      expect(n.note).toBeLessThanOrEqual(HIGH_NOTE)
      expect(n.step + n.length).toBeLessThanOrEqual(totalSteps(DEMO_SONG))
    }
  })

  test("is E minor at 128 BPM over four bars, two phrases opening alike", () => {
    expect(DEMO_SONG.bpm).toBe(128)
    expect(DEMO_SONG.bars).toBe(4)
    const pcs = new Set(DEMO_SONG.notes.map((n) => n.note % 12))
    // E, F sharp, G, B and C: all in E natural minor
    expect([...pcs].every((pc) => [4, 6, 7, 9, 11, 0, 2].includes(pc))).toBe(true)
    const first = DEMO_SONG.notes.filter((n) => n.step < 14)
    const second = DEMO_SONG.notes.filter((n) => n.step >= 32 && n.step < 46)
    expect(second.map((n) => ({ ...n, step: n.step - 32 }))).toEqual(first)
  })

  test("is known as the demo only until it is changed", () => {
    expect(isDemo(DEMO_SONG)).toBe(true)
    expect(isDemo({ ...DEMO_SONG, bpm: 120 })).toBe(false)
    expect(isDemo({ ...DEMO_SONG, notes: DEMO_SONG.notes.slice(1) })).toBe(false)
    expect(isDemo({ ...DEMO_SONG, notes: [] })).toBe(false)
  })
})
