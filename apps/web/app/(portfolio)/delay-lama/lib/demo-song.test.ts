import { describe, expect, test } from "bun:test"
import { DEFAULT_PARAMS, P, PRESETS } from "@/lib/delay-lama/params"
import { MonkProcessor } from "@/lib/delay-lama/processor"
import {
  HIGH_NOTE,
  LOW_NOTE,
  normalizeSong,
  songEvents,
  songFrames,
  stepSeconds,
  totalSteps,
} from "@/lib/delay-lama/song"
import { DEMO_SONG, isDemo, withDemoSound } from "./demo-song"

const SR = 48000

/* Render the demo as the WAV export does: the parameters and every event set up front, rendered
   in the worklet's 128-frame blocks, with the export's 4 s tail. */
function renderDemo(params: readonly number[]) {
  const p = new MonkProcessor(SR, params)
  for (const ev of songEvents(DEMO_SONG, SR)) p.schedule(ev)
  const frames = songFrames(DEMO_SONG, SR) + 4 * SR
  const l = new Float32Array(frames)
  const r = new Float32Array(frames)
  for (let i = 0; i < frames; i += 128) {
    const n = Math.min(128, frames - i)
    p.process(l.subarray(i, i + n), r.subarray(i, i + n), n, i)
  }
  /** the loudest sample from frame a to frame b, in dBFS */
  const dbfs = (a: number, b: number) => {
    let m = 0
    for (let i = Math.max(0, Math.floor(a)); i < Math.min(frames, b); i++)
      m = Math.max(m, Math.abs(l[i]), Math.abs(r[i]))
    return m > 0 ? 20 * Math.log10(m) : -Infinity
  }
  return { dbfs, frames }
}

const SILENT = -50
const framesPerStep = stepSeconds(DEMO_SONG.bpm) * SR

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

  test("keeps the hook's pitches and onsets", () => {
    expect(DEMO_SONG.notes.map((n) => n.note)).toEqual([
      52, 59, 64, 64, 64, 64, 64, 59, 60, 64, 64, 60, 59, 52, 59, 64, 64, 64, 64, 64, 59, 60, 59,
      55, 54, 52,
    ])
    expect(DEMO_SONG.notes.map((n) => n.step)).toEqual([
      0, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 32, 35, 36, 38, 40, 42, 44, 46, 48, 50, 52, 54,
      56,
    ])
  })

  test("is staccato: every note is let go within half a step, before the next begins", () => {
    const events = songEvents(DEMO_SONG, SR)
    for (const n of DEMO_SONG.notes) {
      const on = events.find(
        (e) => e.kind === "noteOn" && e.frame === Math.round(n.step * framesPerStep)
      )
      const off = events.find(
        (e) => e.kind === "noteOff" && e.note === n.note && on && e.frame > on.frame
      )
      expect(on).toBeDefined()
      expect(off).toBeDefined()
      if (on && off) expect(off.frame - on.frame).toBeLessThanOrEqual(framesPerStep * 0.5 + 1)
    }
  })

  test("its sound is dry: no delay and a fast release, over any preset", () => {
    for (const base of [DEFAULT_PARAMS, ...PRESETS.map((p) => p.values)]) {
      const sound = withDemoSound(base)
      expect(sound[P.Delay]).toBe(0)
      expect(sound[P.Release] * 5).toBeLessThanOrEqual(0.02)
    }
    expect(DEFAULT_PARAMS[P.Delay]).toBe(0.8)
  })

  test("rendered as exported, it falls silent between notes and right after the last", () => {
    const { dbfs, frames } = renderDemo(withDemoSound(DEFAULT_PARAMS))
    expect(dbfs(0, frames)).toBeGreaterThan(-12)
    const notes = DEMO_SONG.notes
    for (let i = 0; i < notes.length - 1; i++) {
      // the 20 ms just before the next note starts
      const next = notes[i + 1].step * framesPerStep
      expect(dbfs(next - 0.02 * SR, next)).toBeLessThan(SILENT)
    }
    const lastOff = (notes[notes.length - 1].step + 0.5) * framesPerStep
    expect(dbfs(lastOff + 0.05 * SR, frames)).toBeLessThan(SILENT)
  })

  test("with the default delay it would ring between notes: what the dry sound removes", () => {
    const { dbfs } = renderDemo(DEFAULT_PARAMS)
    const next = DEMO_SONG.notes[1].step * framesPerStep
    expect(dbfs(next - 0.02 * SR, next)).toBeGreaterThan(-40)
  })

  test("is known as the demo only until it is changed", () => {
    expect(isDemo(DEMO_SONG)).toBe(true)
    expect(isDemo({ ...DEMO_SONG, bpm: 120 })).toBe(false)
    expect(isDemo({ ...DEMO_SONG, notes: DEMO_SONG.notes.slice(1) })).toBe(false)
    expect(isDemo({ ...DEMO_SONG, notes: [] })).toBe(false)
    expect(isDemo({ ...DEMO_SONG, gate: undefined })).toBe(false)
  })
})
