import { describe, expect, test } from "bun:test"
import {
  type BackingEvent,
  BackingSynth,
  KICK_SECONDS,
  PUMP_FALL,
  PUMP_HOLD,
  PUMP_RISE,
  pumpGain,
} from "./backing"
import { renderExport } from "./render.test-util"
import { backingEvents, type Song, songFrames, stepSeconds } from "./song"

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

/** The level over 10 ms around frame i, in dB. */
function levelDb(x: Float32Array, i: number) {
  const w = Math.round(0.005 * SR)
  const at = Math.round(i)
  let s = 0
  for (let k = at - w; k < at + w; k++) s += (x[k] ?? 0) ** 2
  return 10 * Math.log10(s / (2 * w) + 1e-20)
}

describe("the bass's pump", () => {
  const held: BackingEvent[] = [
    { kind: "bassOn", frame: 0, note: 40, level: 1 },
    { kind: "bassOff", frame: 2 * SR },
  ]
  const kickAt = SR
  const pumped: Song = {
    bpm: 128,
    bars: 1,
    notes: [],
    kick: { steps: [0, 4, 8, 12], level: 1 },
    bass: { notes: [{ step: 0, length: 16, note: 28 }], level: 1 },
  }

  test("its curve: down before the kick, held, then back up in a straight line", () => {
    expect(pumpGain(-PUMP_FALL - 0.001, 0.9)).toBe(1)
    expect(pumpGain(-PUMP_FALL / 2, 0.9)).toBeCloseTo(0.55, 6)
    expect(pumpGain(0, 0.9)).toBeCloseTo(0.1, 6)
    expect(pumpGain(PUMP_HOLD - 0.001, 0.9)).toBeCloseTo(0.1, 6)
    expect(pumpGain(PUMP_HOLD + PUMP_RISE / 2, 0.9)).toBeCloseTo(0.55, 6)
    expect(pumpGain(PUMP_HOLD + PUMP_RISE, 0.9)).toBe(1)
    expect(pumpGain(0, 0)).toBe(1)
  })

  test("ducks the bass by its depth at the kick's frame and brings it back after", () => {
    const depth = 0.92
    const dry = render(held, 2 * SR).l
    const { l } = render([...held, { kind: "pump", frame: kickAt, depth }], 2 * SR)
    const dip = (t: number) => levelDb(l, kickAt + t * SR) - levelDb(dry, kickAt + t * SR)
    // all the way down from the kick to the end of the hold: 20 log10(0.08), -22 dB
    const bottom = 20 * Math.log10(1 - depth)
    for (const t of [0.01, 0.05, 0.1]) expect(Math.abs(dip(t) - bottom)).toBeLessThan(1)
    // falling before the kick, rising after the hold, and whole again once the rise is over
    expect(Math.abs(dip(-PUMP_FALL - 0.01))).toBeLessThan(0.01)
    expect(dip(-0.02)).toBeLessThan(-3)
    expect(dip(PUMP_HOLD + PUMP_RISE / 2)).toBeGreaterThan(-8)
    expect(dip(PUMP_HOLD + PUMP_RISE / 2)).toBeLessThan(-3)
    expect(Math.abs(dip(PUMP_HOLD + PUMP_RISE + 0.01))).toBeLessThan(0.01)
  })

  test("leaves the kick alone: only the bass pumps", () => {
    const kick: BackingEvent[] = [{ kind: "kick", frame: kickAt, level: 1 }]
    const a = render(kick, 2 * SR).l
    const b = render([...kick, { kind: "pump", frame: kickAt, depth: 0.9 }], 2 * SR).l
    expect(b).toEqual(a)
  })

  test("a pump of 0, or none, renders the same, sample for sample", () => {
    const a = render(held, 2 * SR).l
    const b = render([...held, { kind: "pump", frame: kickAt, depth: 0 }], 2 * SR).l
    expect(b).toEqual(a)
    const bass = { notes: [{ step: 0, length: 16, note: 28 }], level: 1, pump: 0 }
    expect(backingEvents({ ...pumped, bass }, SR)).toEqual(backingEvents(pumped, SR))
  })

  test("pumps on every kick step of a song, the kick muted or not, and not with no bass", () => {
    const song: Song = {
      ...pumped,
      kick: { steps: [0, 4, 8, 12], level: 1, muted: true },
      bass: { notes: [{ step: 0, length: 16, note: 28 }], level: 1, pump: 0.5 },
    }
    const pumps = backingEvents(song, SR).filter((e) => e.kind === "pump")
    expect(pumps.map((e) => e.frame)).toEqual(
      [0, 4, 8, 12].map((s) => Math.round(s * stepSeconds(128) * SR))
    )
    const mutedBass = { ...song, bass: { notes: [], level: 1, pump: 0.5, muted: true } }
    expect(backingEvents(mutedBass, SR).some((e) => e.kind === "pump")).toBe(false)
  })

  test("clearing drops the pumps still to come, as it drops the notes", () => {
    const b = new BackingSynth(SR)
    b.schedule({ kind: "bassOn", frame: 0, note: 40, level: 1 })
    b.schedule({ kind: "pump", frame: SR, depth: 0.9 })
    const l = new Float32Array(2 * SR)
    const r = new Float32Array(2 * SR)
    b.process(l.subarray(0, 4800), r.subarray(0, 4800), 4800, 0)
    b.clearScheduled()
    for (let i = 4800; i < 2 * SR; i += 128) {
      const n = Math.min(128, 2 * SR - i)
      b.process(l.subarray(i, i + n), r.subarray(i, i + n), n, i)
    }
    const ref = render([{ kind: "bassOn", frame: 0, note: 40, level: 1 }], 2 * SR).l
    expect(levelDb(l, SR + 0.05 * SR)).toBeCloseTo(levelDb(ref, SR + 0.05 * SR), 3)
  })

  test("a pump sent right after a clear, before the next block, still pumps", () => {
    // Play sends a clear and then the next pass; the worklet can take both between two blocks
    const bass: BackingEvent = { kind: "bassOn", frame: 0, note: 40, level: 1 }
    const b = new BackingSynth(SR)
    b.schedule(bass)
    const l = new Float32Array(2 * SR)
    const r = new Float32Array(2 * SR)
    b.process(l.subarray(0, 4800), r.subarray(0, 4800), 4800, 0)
    b.clearScheduled()
    b.schedule({ kind: "pump", frame: SR, depth: 0.9 })
    for (let i = 4800; i < 2 * SR; i += 128) {
      const n = Math.min(128, 2 * SR - i)
      b.process(l.subarray(i, i + n), r.subarray(i, i + n), n, i)
    }
    const ref = render([bass], 2 * SR).l
    const dip = levelDb(l, SR + 0.05 * SR) - levelDb(ref, SR + 0.05 * SR)
    expect(Math.abs(dip - 20 * Math.log10(0.1))).toBeLessThan(1)
  })
})
