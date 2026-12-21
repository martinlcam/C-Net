import { describe, expect, test } from "bun:test"
import { BackingSynth, KICK_SECONDS } from "./backing"
import { renderExport } from "./render.test-util"
import { type Song, songFrames, stepSeconds } from "./song"

const SR = 48000

function render(events: Parameters<BackingSynth["schedule"]>[0][], frames: number) {
  const b = new BackingSynth(SR)
  for (const e of events) b.schedule(e)
  const l = new Float32Array(frames)
  const r = new Float32Array(frames)
  for (let i = 0; i < frames; i += 128) {
    const n = Math.min(128, frames - i)
    b.process(l.subarray(i, i + n), r.subarray(i, i + n), n, i)
  }
  return { l, r }
}

const peak = (x: Float32Array, a: number, b: number) => {
  let m = 0
  for (let i = Math.max(0, a); i < Math.min(x.length, b); i++) m = Math.max(m, Math.abs(x[i]))
  return m
}

/** Energy under 120 Hz: a one-pole low-pass, twice, then the mean square. */
function lowEnergy(x: Float32Array, a: number, b: number) {
  const k = 1 - Math.exp((-2 * Math.PI * 120) / SR)
  let p = 0
  let q = 0
  let sum = 0
  for (let i = Math.max(0, a - 2400); i < b; i++) {
    p += k * ((x[i] ?? 0) - p)
    q += k * (p - q)
    if (i >= a) sum += q * q
  }
  return sum / (b - a)
}

/** Zero crossings per second over a span: twice the frequency of a plain tone. */
function crossingsHz(x: Float32Array, a: number, b: number) {
  let n = 0
  for (let i = a + 1; i < b; i++) if (x[i - 1] < 0 !== x[i] < 0) n++
  return n / 2 / ((b - a) / SR)
}

describe("the backing synth", () => {
  test("a kick starts at its frame, to the sample, and is gone after 180 ms", () => {
    const { l } = render([{ kind: "kick", frame: 1000, level: 1 }], SR)
    expect(peak(l, 0, 1000)).toBe(0)
    expect(peak(l, 1000, 1010)).toBeGreaterThan(0)
    expect(peak(l, 1000, 1000 + 0.05 * SR)).toBeGreaterThan(0.2)
    expect(peak(l, 1000 + KICK_SECONDS * SR + 1, SR)).toBe(0)
  })

  test("the kick drops in pitch, from about 150 Hz towards 50", () => {
    const { l } = render([{ kind: "kick", frame: 0, level: 1 }], SR)
    const early = crossingsHz(l, 0.001 * SR, 0.012 * SR)
    const late = crossingsHz(l, 0.08 * SR, 0.16 * SR)
    expect(early).toBeGreaterThan(100)
    expect(late).toBeGreaterThan(40)
    expect(late).toBeLessThan(60)
  })

  test("the bass plays its note's pitch, then lets go", () => {
    // E2, 82.4 Hz: its sine leads the crossings
    const { l } = render(
      [
        { kind: "bassOn", frame: 0, note: 40, level: 1 },
        { kind: "bassOff", frame: SR / 2 },
      ],
      SR
    )
    expect(Math.abs(crossingsHz(l, 0.1 * SR, 0.4 * SR) - 82.4)).toBeLessThan(4)
    expect(peak(l, SR / 2 + 0.04 * SR, SR)).toBe(0)
  })

  test("clear drops what is scheduled; allOff lets the bass go", () => {
    const b = new BackingSynth(SR)
    b.schedule({ kind: "kick", frame: 100, level: 1 })
    b.clearScheduled()
    b.schedule({ kind: "bassOn", frame: 0, note: 28, level: 1 })
    const l = new Float32Array(SR)
    b.process(l.subarray(0, 4800), l.subarray(0, 4800), 4800, 0)
    b.allOff()
    b.process(l.subarray(4800), l.subarray(4800), SR - 4800, 4800)
    expect(peak(l, 4800 + 0.04 * SR, SR)).toBe(0)
  })
})

describe("the WAV export with a backing", () => {
  const kick = { steps: [0, 4, 8, 12], level: 1 }
  const song: Song = { bpm: 128, bars: 1, notes: [], kick }
  const fps = stepSeconds(128) * SR

  test("has low-frequency energy on each kick step and little between them", () => {
    const { l } = renderExport(song, [], SR)
    for (const s of kick.steps) {
      const at = Math.round(s * fps)
      const on = lowEnergy(l, at, at + 0.1 * SR)
      // the off-beat 16th after the kick has rung out
      const off = lowEnergy(l, at + Math.round(2 * fps), at + Math.round(2 * fps) + 0.1 * SR)
      expect(on).toBeGreaterThan(1e-3)
      expect(on).toBeGreaterThan(off * 100)
    }
  })

  test("is silent where the kick lane is muted", () => {
    const { l } = renderExport({ ...song, kick: { ...kick, muted: true } }, [], SR)
    expect(peak(l, 0, songFrames(song, SR))).toBe(0)
  })
})
