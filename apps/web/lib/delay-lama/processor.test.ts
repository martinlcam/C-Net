import { describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { buildWorklet } from "../../scripts/build-delay-lama-worklet"
import { lookupFormant, noteToHz } from "./monksynth/voice"
import {
  applyState,
  DEFAULT_PARAMS,
  NUM_PARAMS,
  P,
  PitchBendMode,
  PRESETS,
  pitchBendModeToNormalized,
} from "./params"
import { ccToParam, MonkProcessor, midiToEvent, NOTE_ACTIVE, type OutputChange } from "./processor"
import { PROTOCOL_VERSION, WORKLET_NAME } from "./protocol"
import { DEFAULT_SONG, songEvents, songFrames } from "./song"

const SR = 48000
const BLOCK = 128

/** Render frames in worklet-sized blocks, collecting the output changes. */
function render(p: MonkProcessor, frames: number, from = 0) {
  const l = new Float32Array(frames)
  const r = new Float32Array(frames)
  const changes: OutputChange[] = []
  for (let i = 0; i < frames; i += BLOCK) {
    const n = Math.min(BLOCK, frames - i)
    changes.push(...p.process(l.subarray(i, i + n), r.subarray(i, i + n), n, from + i))
  }
  return { l, r, changes }
}

const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length)

describe("params", () => {
  test("defaults are Rabten, MonkSynth's default preset", () => {
    expect(DEFAULT_PARAMS).toHaveLength(NUM_PARAMS)
    expect(PRESETS[0].name).toBe("Rabten")
    expect(PRESETS[0].values).toEqual(DEFAULT_PARAMS.slice(0, 19))
    for (const preset of PRESETS) expect(preset.values).toHaveLength(19)
  })

  test("a short state leaves the rest as it was and skips non-finite values", () => {
    const current = DEFAULT_PARAMS.map(() => 0.25)
    const next = applyState(current, [1, Number.NaN, 0])
    expect(next.slice(0, 4)).toEqual([1, 0.25, 0, 0.25])
    expect(next).toHaveLength(NUM_PARAMS)
  })
})

describe("MIDI", () => {
  test("notes, with note on at velocity 0 as note off", () => {
    expect(midiToEvent([0x90, 60, 127], 0, 5)).toEqual({
      kind: "noteOn",
      frame: 5,
      note: 60,
      velocity: 1,
    })
    expect(midiToEvent([0x91, 60, 0], 0, 5)).toEqual({ kind: "noteOff", frame: 5, note: 60 })
    expect(midiToEvent([0x80, 61, 64], 0, 5)).toEqual({ kind: "noteOff", frame: 5, note: 61 })
  })

  test("CC1, 5, 7, 12 and 13 as the controller maps them; others are ignored", () => {
    expect([1, 5, 7, 12, 13, 64].map(ccToParam)).toEqual([
      P.Vibrato,
      P.PortTime,
      P.Level,
      P.Delay,
      P.HeadSize,
      -1,
    ])
    expect(midiToEvent([0xb0, 12, 127], 0, 0)).toEqual({
      kind: "param",
      frame: 0,
      id: P.Delay,
      value: 1,
    })
    expect(midiToEvent([0xb0, 64, 127], 0, 0)).toBeNull()
    expect(midiToEvent([0xf8], 0, 0)).toBeNull()
  })

  test("the pitch wheel goes where the routing sends it", () => {
    const wheel = (mode: PitchBendMode) =>
      midiToEvent([0xe0, 0x7f, 0x7f], pitchBendModeToNormalized(mode), 0)
    expect(wheel(PitchBendMode.Classic)).toMatchObject({ id: P.Vowel, value: 1 })
    expect(wheel(PitchBendMode.Pitch)).toMatchObject({ id: P.PitchBend, value: 1 })
    expect(wheel(PitchBendMode.Both)).toMatchObject({ id: P.PitchWheelRaw, value: 1 })
    expect(wheel(PitchBendMode.BothInverted)).toMatchObject({ id: P.PitchWheelRaw })
    expect(midiToEvent([0xe0, 0, 0x40], 0, 0)).toMatchObject({ value: 8192 / 16383 })
  })
})

describe("MonkProcessor", () => {
  test("a note sounds, says it is held, and is let go", () => {
    const p = new MonkProcessor(SR)
    p.schedule({ kind: "noteOn", frame: 300, note: 57, velocity: 1 })
    p.schedule({ kind: "noteOff", frame: SR / 2, note: 57 })
    const { l, changes } = render(p, SR * 2)
    expect(rms(l.subarray(0, 300))).toBe(0)
    expect(rms(l.subarray(1000, SR / 2))).toBeGreaterThan(0.01)
    expect(changes.filter((c) => c.id === NOTE_ACTIVE).map((c) => c.value)).toEqual([1, 0])
  })

  test("an event lands on its own frame inside a block", () => {
    const p = new MonkProcessor(SR)
    p.schedule({ kind: "noteOn", frame: 1000, note: 60, velocity: 1 })
    const { l } = render(p, 2048)
    // the voice's first grain starts at the note's frame, not at the block's
    expect(l.subarray(0, 1000).every((v) => v === 0)).toBe(true)
    expect(rms(l.subarray(1000, 2048))).toBeGreaterThan(0)
  })

  test("at the same frame parameters go before notes, then in arrival order", () => {
    const a = new MonkProcessor(SR)
    a.schedule({ kind: "noteOn", frame: 0, note: 60, velocity: 1 })
    a.schedule({ kind: "param", frame: 0, id: P.Vowel, value: 1 })
    const b = new MonkProcessor(SR)
    b.applyParameter(P.Vowel, 1)
    b.noteOn(60, 1)
    expect(render(a, 4096).l).toEqual(render(b, 4096).l)
  })

  test("the XY pad sings at its pitch and echoes the vowel it glides to", () => {
    const p = new MonkProcessor(SR)
    p.applyParameter(P.XYNoteOn, 1)
    p.applyParameter(P.XYVowel, 1)
    p.applyParameter(P.XYPitchTarget, 0)
    expect(p.xyNoteActive).toBe(true)
    const { l, changes } = render(p, SR / 2)
    expect(rms(l)).toBeGreaterThan(0.01)
    const vowels = changes.filter((c) => c.id === P.Vowel).map((c) => c.value)
    expect(vowels.length).toBeGreaterThanOrEqual(5)
    expect(vowels[vowels.length - 1]).toBeGreaterThan(vowels[0])
    p.applyParameter(P.XYNoteOn, 0)
    const after = render(p, SR * 2, SR / 2)
    expect(after.changes.some((c) => c.id === NOTE_ACTIVE && c.value === 0)).toBe(true)
  })

  test("in the Both modes the wheel bends and moves the vowel, inverted or not", () => {
    for (const [mode, vowel] of [
      [PitchBendMode.Both, 0.8],
      [PitchBendMode.BothInverted, 0.2],
    ] as const) {
      const p = new MonkProcessor(SR)
      p.applyParameter(P.PitchBendRouting, pitchBendModeToNormalized(mode))
      p.schedule({ kind: "param", frame: 0, id: P.PitchWheelRaw, value: 0.8 })
      const { changes } = render(p, BLOCK)
      expect(p.params[P.PitchBend]).toBeCloseTo(0.8, 6)
      expect(changes.find((c) => c.id === P.Vowel)?.value).toBeCloseTo(vowel, 6)
    }
    // in Classic the raw wheel does nothing
    const p = new MonkProcessor(SR)
    p.applyParameter(P.PitchWheelRaw, 0.8)
    expect(p.params[P.PitchBend]).toBe(0.5)
  })

  test("allNotesOff lets every key and the pad go and drops scheduled notes", () => {
    const p = new MonkProcessor(SR)
    p.noteOn(60, 1)
    p.noteOn(64, 1)
    p.applyParameter(P.XYNoteOn, 1)
    p.schedule({ kind: "noteOn", frame: SR, note: 67, velocity: 1 })
    p.schedule({ kind: "param", frame: SR, id: P.Vowel, value: 0 })
    p.allNotesOff()
    expect(p.xyNoteActive).toBe(false)
    expect(p.midiNoteCount).toBe(0)
    expect(p.scheduledCount).toBe(1)
    const { l } = render(p, SR * 3)
    expect(rms(l.subarray(SR * 2))).toBeLessThan(1e-4)
  })
})

describe("the voice", () => {
  /** Magnitude of one frequency in a Hann-windowed signal. */
  const mag = (x: Float32Array, hz: number) => {
    let re = 0
    let im = 0
    for (let i = 0; i < x.length; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (x.length - 1))
      re += x[i] * w * Math.cos((2 * Math.PI * hz * i) / SR)
      im -= x[i] * w * Math.sin((2 * Math.PI * hz * i) / SR)
    }
    return Math.hypot(re, im)
  }
  /** The harmonic of f0 strongest between lo and hi Hz. */
  const strongest = (x: Float32Array, f0: number, lo: number, hi: number) => {
    let best = 0
    let at = 0
    for (let k = Math.ceil(lo / f0); k * f0 <= hi; k++) {
      const m = mag(x, k * f0)
      if (m > best) {
        best = m
        at = k * f0
      }
    }
    return at
  }

  test("its spectrum peaks at MonkSynth's formants for each vowel", () => {
    const note = 48
    const f0 = noteToHz(note)
    for (const vowel of [0, 0.5, 0.75, 1]) {
      const p = new MonkProcessor(SR)
      p.applyParameter(P.Delay, 0)
      p.applyParameter(P.Aspiration, 0)
      p.applyParameter(P.Vowel, vowel)
      p.noteOn(note, 1)
      // the steady second half of a one-second note
      const x = render(p, SR).l.subarray(SR / 2)
      const f1 = lookupFormant(0, vowel)
      const f2 = lookupFormant(1, vowel)
      expect(Math.abs(strongest(x, f0, 150, 1300) - f1)).toBeLessThanOrEqual(f0)
      if (f2 > 1500) expect(Math.abs(strongest(x, f0, 1500, 2600) - f2)).toBeLessThanOrEqual(f0)
    }
  })

  test("the default song renders to sound and dies away", () => {
    const p = new MonkProcessor(SR)
    for (const ev of songEvents(DEFAULT_SONG, SR)) p.schedule(ev)
    const frames = songFrames(DEFAULT_SONG, SR)
    const { l, r } = render(p, frames + SR * 6)
    expect(rms(l.subarray(0, frames))).toBeGreaterThan(0.01)
    expect(rms(r.subarray(0, frames))).toBeGreaterThan(0.01)
    expect(rms(l.subarray(frames + SR * 5))).toBeLessThan(1e-3)
  })
})

test("the worklet bundles into one script that registers the processor", async () => {
  const out = await buildWorklet(mkdtempSync(join(tmpdir(), "delay-lama-")))
  const js = readFileSync(out, "utf8")
  expect(js).toContain("registerProcessor")
  expect(js).toContain(`"${WORKLET_NAME}"`)
  expect(js).not.toMatch(/^\s*import\s/m)
})

test("the bundled worklet answers the page's hello with its protocol version", async () => {
  const out = await buildWorklet(mkdtempSync(join(tmpdir(), "delay-lama-")))
  const js = readFileSync(out, "utf8")
  const sent: unknown[] = []
  type Port = { onmessage: ((e: { data: unknown }) => void) | null; postMessage(m: unknown): void }
  class FakeProcessor {
    readonly port: Port = { onmessage: null, postMessage: (m) => sent.push(m) }
  }
  let Ctor: (new (options?: unknown) => FakeProcessor) | null = null
  const register = (name: string, ctor: typeof Ctor) => {
    if (name === WORKLET_NAME) Ctor = ctor
  }
  // the AudioWorkletGlobalScope's names, as the bundle expects them
  new Function("registerProcessor", "AudioWorkletProcessor", "sampleRate", "currentFrame", js)(
    register,
    FakeProcessor,
    SR,
    0
  )
  if (!Ctor) throw new Error("the worklet registered no processor")
  const node = new (Ctor as new (options?: unknown) => FakeProcessor)({ processorOptions: {} })
  node.port.onmessage?.({ data: { type: "hello", version: PROTOCOL_VERSION } })
  expect(sent).toEqual([{ type: "hello", version: PROTOCOL_VERSION }])
})
