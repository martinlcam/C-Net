import { describe, expect, it } from "bun:test"
import { MonkDelay } from "./delay"
import { MonkSynthEngine } from "./engine"
import { defaultParams, PARAMS, unisonCount } from "./params"
import { MonkShell } from "./shell"
import {
  buildFormantTables,
  FORMANT_FREQS,
  getTables,
  grainPeriod,
  hzToNote,
  lookupFormant,
  noteToHz,
  pitchAmplitude,
  SPLINE_SEG_SIZE,
} from "./tables"

const SR = 44100

function render(shell: MonkShell, frames: number) {
  const l = new Float32Array(frames)
  const r = new Float32Array(frames)
  for (let i = 0; i < frames; i += 128) {
    const n = Math.min(128, frames - i)
    const bl = new Float32Array(n)
    const br = new Float32Array(n)
    shell.process(bl, br, n)
    l.set(bl, i)
    r.set(br, i)
  }
  return { l, r }
}

const rms = (a: Float32Array, from = 0, to = a.length) => {
  let s = 0
  for (let i = from; i < to; i++) s += a[i] * a[i]
  return Math.sqrt(s / (to - from))
}

describe("formant tables", () => {
  const tables = buildFormantTables()

  it("passes through the vowel control points at each segment start", () => {
    for (let f = 0; f < 3; f++) {
      for (let v = 0; v < 4; v++) {
        expect(tables[f][v * SPLINE_SEG_SIZE]).toBeCloseTo(FORMANT_FREQS[f][v], 3)
      }
      expect(tables[f][1279]).toBeCloseTo(FORMANT_FREQS[f][4], 0)
    }
  })

  it("interpolates between table entries and clamps the vowel", () => {
    expect(lookupFormant(tables[0], 0)).toBeCloseTo(280, 3)
    expect(lookupFormant(tables[0], -5)).toBeCloseTo(280, 3)
    expect(lookupFormant(tables[0], 99)).toBeCloseTo(270, 0)
    const mid = lookupFormant(tables[1], 0.5)
    expect(mid).toBeGreaterThan(1000)
    expect(mid).toBeLessThan(1300)
  })
})

describe("pitch maths", () => {
  it("converts between notes and hertz", () => {
    expect(noteToHz(69)).toBeCloseTo(440, 6)
    expect(noteToHz(57)).toBeCloseTo(220, 6)
    expect(hzToNote(440)).toBeCloseTo(69, 6)
  })

  it("quantises the grain period to 32 steps per semitone", () => {
    const a = grainPeriod(SR, 60)
    // the original sounds an octave under the note number: note 60 grains at C3 (130.8 Hz)
    expect(SR / a).toBeCloseTo(130.8, 0)
    expect(grainPeriod(SR, 60.01)).toBe(a) // inside one 1/32 semitone step
    expect(grainPeriod(SR, 60.04)).toBeLessThan(a)
    expect(grainPeriod(SR, Number.NaN)).toBeGreaterThanOrEqual(1)
  })

  it("makes high notes louder-compensated less than low ones", () => {
    expect(pitchAmplitude(48)).toBeGreaterThan(pitchAmplitude(72))
    expect(pitchAmplitude(-100)).toBe(3)
  })
})

describe("grain tables", () => {
  it("builds a 20 ms grain with a closing window", () => {
    const t = getTables(SR)
    expect(t.grainLen).toBe(882)
    expect(t.cosWindow[0]).toBeCloseTo(0, 6)
    expect(t.cosWindow[200]).toBe(1)
    expect(t.cosWindow[881]).toBeLessThan(0.5)
    expect(t.expDecay[0]).toBe(1)
    expect(t.expDecay[100]).toBeLessThan(t.expDecay[10])
  })

  it("clamps the grain above 192 kHz instead of overrunning", () => {
    expect(getTables(384000).grainLen).toBe(3840)
  })
})

describe("delay", () => {
  it("is silent for silence and stable with feedback", () => {
    const d = new MonkDelay(SR)
    d.setMix(1)
    const input = new Float32Array(SR * 4)
    input[0] = 1
    const l = new Float32Array(input.length)
    const r = new Float32Array(input.length)
    d.process(input, l, r, input.length)
    expect(l[0]).toBe(1)
    expect(Math.max(...l.map(Math.abs))).toBeLessThanOrEqual(1)
    expect(rms(l, SR * 3)).toBeLessThan(0.05)
    // right tap is later than left (about 310 ms versus 398 ms at the default rate)
    const firstL = l.findIndex((v, i) => i > 100 && Math.abs(v) > 0.1)
    const firstR = r.findIndex((v, i) => i > 100 && Math.abs(v) > 0.1)
    expect(firstR).toBeGreaterThan(firstL)
  })
})

describe("synth", () => {
  it("is silent until a note, sounds during it, and finishes after it", () => {
    const shell = new MonkShell(SR)
    expect(rms(render(shell, 2048).l)).toBe(0)
    shell.schedule([{ frame: shell.currentFrame, event: { type: "noteOn", note: 57 } }])
    const on = render(shell, SR / 2)
    expect(rms(on.l, SR / 4)).toBeGreaterThan(0.001)
    expect(on.l.every(Number.isFinite)).toBe(true)
    expect(Math.max(...on.l.map(Math.abs))).toBeLessThan(2)
    shell.schedule([{ frame: shell.currentFrame, event: { type: "noteOff", note: 57 } }])
    render(shell, SR * 6)
    expect(rms(render(shell, 4096).l)).toBeLessThan(1e-4)
  })

  it("is deterministic", () => {
    const run = () => {
      const s = new MonkShell(SR)
      s.schedule([{ frame: 0, event: { type: "noteOn", note: 60 } }])
      return render(s, 8192).l
    }
    expect(run()).toEqual(run())
  })

  it("applies events at their own frame", () => {
    const s = new MonkShell(SR)
    s.schedule([{ frame: 5000, event: { type: "noteOn", note: 60 } }])
    const { l } = render(s, 8192)
    expect(rms(l, 0, 5000)).toBe(0)
    expect(rms(l, 6000, 8192)).toBeGreaterThan(0)
  })

  it("keeps last-note priority on the note stack", () => {
    const e = new MonkSynthEngine(SR)
    e.noteOn(60)
    e.noteOn(64)
    expect(e.held.map((h) => h.note)).toEqual([60, 64])
    e.noteOff(64)
    expect(e.voices[0].targetPitch).toBeCloseTo(60, 3)
    e.noteOff(60)
    expect(e.voices[0].active).toBe(false)
  })

  it("moves a different vowel to different formants", () => {
    const grainFor = (vowel: number) => {
      const e = new MonkSynthEngine(SR)
      e.setGlide(0)
      e.setVowel(vowel)
      e.noteOn(57)
      e.process(new Float32Array(512), new Float32Array(512), 512)
      return Array.from(e.voices[0].grain.slice(0, 200))
    }
    expect(grainFor(0)).not.toEqual(grainFor(1))
  })

  it("routes CCs onto the plugin parameters and the pitch wheel onto the vowel", () => {
    const s = new MonkShell(SR)
    s.schedule([
      { frame: 0, event: { type: "cc", cc: 1, value: 127 } },
      { frame: 0, event: { type: "cc", cc: 12, value: 0 } },
      { frame: 0, event: { type: "wheel", value: 0.25 } },
    ])
    render(s, 128)
    expect(s.params.vibrato).toBe(1)
    expect(s.params.delay).toBe(0)
    expect(s.params.vowel).toBe(0.25)
  })

  it("starts from the plugin's defaults", () => {
    const d = defaultParams()
    expect(d.delay).toBe(0.8)
    expect(d.portTime).toBe(0.5)
    expect(PARAMS).toHaveLength(17)
    expect(unisonCount(0)).toBe(1)
    expect(unisonCount(1)).toBe(10)
  })
})
