import { describe, expect, test } from "bun:test"
import reference from "./__fixtures__/c-reference.json"
import { DELAY_TIME_L_44100, DELAY_TIME_R_44100, MonkDelay } from "./delay"
import { detunedHz, MonkSynthEngine } from "./synth"
import {
  EnvStage,
  FORMANT_FREQS,
  FORMANT_TBL,
  grainLenFor,
  grainPeriod,
  hzToNote,
  lookupFormant,
  MonkVoice,
  noteToHz,
  SPLINE_TBL_SIZE,
} from "./voice"

type Scenario = {
  sampleRate: number
  frames: number
  script: [number, string, number][]
  window: number
  rms: [number, number][]
  slices: { at: number; l: number[]; r: number[] }[]
}

/** Drives the engine as __fixtures__/reference-harness.c drives the C one. */
function render(sc: Scenario): { l: Float32Array; r: Float32Array } {
  const s = new MonkSynthEngine(sc.sampleRate)
  const l = new Float32Array(sc.frames)
  const r = new Float32Array(sc.frames)
  const L = new Float32Array(256)
  const R = new Float32Array(256)
  let pos = 0
  const f = Math.fround
  for (const [frame, cmd, v] of sc.script) {
    while (pos < frame && pos < sc.frames) {
      const n = Math.min(frame - pos, 256)
      s.process(L, R, n)
      l.set(L.subarray(0, n), pos)
      r.set(R.subarray(0, n), pos)
      pos += n
    }
    const x = f(v)
    const commands: Record<string, () => void> = {
      on: () => s.noteOn(v, 1),
      off: () => s.noteOff(v),
      hz: () => s.setPitchHz(x),
      restore: () => s.restoreNoteStack(),
      vowel: () => s.setVowel(x),
      voice: () => s.setVoice(x),
      glide: () => s.setGlide(x),
      vib: () => s.setVibrato(x),
      vibrate: () => s.setVibratoRate(x),
      bend: () => s.setPitchBend(x),
      asp: () => s.setAspiration(x),
      att: () => s.setAttack(x),
      dec: () => s.setDecay(x),
      sus: () => s.setSustain(x),
      rel: () => s.setRelease(x),
      uni: () => s.setUnison(v),
      det: () => s.setUnisonDetune(x),
      spread: () => s.setUnisonVoiceSpread(x),
      mix: () => s.setDelayMix(x),
      rate: () => s.setDelayRate(x),
      level: () => s.setLevel(x),
      end: () => {},
    }
    commands[cmd]()
  }
  return { l, r }
}

describe("against MonkSynth's C DSP", () => {
  for (const [name, sc] of Object.entries(reference as unknown as Record<string, Scenario>)) {
    test(`${name} renders as the C does`, () => {
      const { l, r } = render(sc)
      sc.rms.forEach(([rl, rr], w) => {
        let sl = 0
        let sr = 0
        for (let i = w * sc.window; i < (w + 1) * sc.window; i++) {
          sl += l[i] * l[i]
          sr += r[i] * r[i]
        }
        expect(Math.sqrt(sl / sc.window)).toBeCloseTo(rl, 6)
        expect(Math.sqrt(sr / sc.window)).toBeCloseTo(rr, 6)
      })
      for (const slice of sc.slices) {
        for (let i = 0; i < 64; i++) {
          expect(l[slice.at + i]).toBeCloseTo(slice.l[i], 6)
          expect(r[slice.at + i]).toBeCloseTo(slice.r[i], 6)
        }
      }
    })
  }
})

describe("tables and pitch", () => {
  test("the formant splines pass through the five vowels", () => {
    for (let fm = 0; fm < 3; fm++) {
      for (let k = 0; k < 4; k++) expect(FORMANT_TBL[fm][k * 320]).toBe(FORMANT_FREQS[fm][k])
      expect(lookupFormant(fm, 0)).toBe(FORMANT_FREQS[fm][0])
    }
    expect(FORMANT_TBL[0].length).toBe(SPLINE_TBL_SIZE)
    // the middle point, an open 'a', has the highest first formant
    expect(lookupFormant(0, 0.5)).toBeCloseTo(800, 0)
  })

  test("note and Hz convert both ways", () => {
    expect(noteToHz(69)).toBe(440)
    expect(hzToNote(440)).toBe(69)
    expect(hzToNote(noteToHz(57))).toBeCloseTo(57, 4)
  })

  test("the grain period is quantised to 32 steps a semitone, an octave down", () => {
    // as the C does, grains repeat at the note an octave below (pitch table from MIDI 0, -12)
    expect(grainPeriod(48000, 69)).toBeCloseTo(48000 / 220, 0)
    // a fraction under a 1/32 step does not move it
    expect(grainPeriod(48000, 60)).toBe(grainPeriod(48000, 60 + 1 / 64))
    expect(grainPeriod(48000, 60)).not.toBe(grainPeriod(48000, 60 + 1 / 16))
    expect(grainPeriod(48000, 1e9)).toBeGreaterThanOrEqual(1)
  })

  test("grains are 20 ms, cut at 192 kHz", () => {
    expect(grainLenFor(44100)).toBe(882)
    expect(grainLenFor(48000)).toBe(960)
    expect(grainLenFor(384000)).toBe(3840)
  })

  test("the LCG matches the C's uint32 arithmetic", () => {
    const v = new MonkVoice(48000)
    v.rngState = 12345
    const a = v.nextRand()
    // 12345 * 1103515245 + 12345 mod 2^32 = 3554416254
    expect(v.rngState).toBe(3554416254)
    expect(a).toBe(((3554416254 >>> 16) & 0x7fff) / 32768)
  })
})

describe("voice", () => {
  test("the ADSR rises, decays to the sustain, then releases to idle", () => {
    const v = new MonkVoice(48000)
    v.setAttack(0.01)
    v.setDecay(0.01)
    v.setSustain(0.5)
    v.setRelease(0.01)
    v.noteOn(220)
    expect(v.envStage).toBe(EnvStage.Attack)
    for (let i = 0; i < 480; i++) v.envTick()
    expect(v.envLevel).toBeGreaterThan(0.99)
    for (let i = 0; i < 960; i++) v.envTick()
    expect(v.envStage).toBe(EnvStage.Sustain)
    expect(v.envLevel).toBeCloseTo(0.5, 5)
    v.noteOff()
    for (let i = 0; i < 1000; i++) v.envTick()
    expect(v.envStage).toBe(EnvStage.Idle)
    expect(v.isActive()).toBe(false)
  })

  test("MIDI glide slews at 12 semitones per second scaled by the knob", () => {
    const v = new MonkVoice(48000)
    v.setGlide(0.99)
    v.noteOn(noteToHz(48))
    v.noteOn(noteToHz(60))
    for (let i = 0; i < 48000 / 2; i++) v.applyPortamento()
    expect(v.currentPitch).toBeCloseTo(54, 1)
  })

  test("the XY pad ramps in ten ticks of 10 ms", () => {
    const v = new MonkVoice(48000)
    v.minGlide = 0.035
    v.noteOn(noteToHz(48))
    v.setPitchTarget(noteToHz(60))
    for (let i = 0; i < 480 * 5; i++) v.applyPortamento()
    expect(v.currentPitch).toBeCloseTo(54, 3)
    for (let i = 0; i < 480 * 5; i++) v.applyPortamento()
    expect(v.currentPitch).toBe(v.targetPitch)
  })
})

describe("engine and delay", () => {
  test("unison detune spreads symmetrically in cents", () => {
    expect(detunedHz(220, 50, 0, 1)).toBe(220)
    expect(detunedHz(220, 50, 0, 3)).toBeCloseTo(220 * 2 ** (-50 / 1200), 3)
    expect(detunedHz(220, 50, 1, 3)).toBeCloseTo(220, 4)
    expect(detunedHz(220, 50, 2, 3)).toBeCloseTo(220 * 2 ** (50 / 1200), 3)
  })

  test("the note stack falls back to the note held before", () => {
    const s = new MonkSynthEngine(48000)
    s.setGlide(0)
    s.noteOn(60)
    s.noteOn(64)
    s.noteOff(64)
    expect(s.voices[0].targetPitch).toBeCloseTo(60, 4)
    s.noteOff(60)
    expect(s.isActive()).toBe(false)
  })

  test("the delay taps scale by 0.1 + 1.9 x rate and by the sample rate", () => {
    const d = new MonkDelay(44100)
    expect(d.targetDelayL).toBeCloseTo(DELAY_TIME_L_44100 * 1.05, 1)
    expect(d.targetDelayR).toBeCloseTo(DELAY_TIME_R_44100 * 1.05, 1)
    d.setRate(0)
    expect(d.targetDelayL).toBeCloseTo(DELAY_TIME_L_44100 * 0.1, 1)
    const d48 = new MonkDelay(48000)
    expect(d48.targetDelayL).toBeCloseTo(DELAY_TIME_L_44100 * 1.05 * (48000 / 44100), 0)
  })

  test("the delay feeds an impulse back at half and dies away", () => {
    const d = new MonkDelay(44100)
    d.setMix(1)
    const n = 44100 * 4
    const input = new Float32Array(n)
    input[0] = 1
    const l = new Float32Array(n)
    const r = new Float32Array(n)
    d.process(input, l, r, n)
    expect(l[0]).toBe(1)
    // the impulse lands between two samples of the fractional tap: sum around it
    const tap = Math.floor(d.targetDelayL)
    const near = (at: number) => Math.abs(l[at - 1]) + Math.abs(l[at]) + Math.abs(l[at + 1])
    const first = near(tap)
    expect(first).toBeGreaterThan(0.9)
    expect(near(tap * 2 + 1)).toBeLessThan(first * 0.6)
    expect(near(tap * 2 + 1)).toBeGreaterThan(first * 0.3)
    let tail = 0
    for (let i = n - 44100; i < n; i++) tail = Math.max(tail, Math.abs(l[i]))
    expect(tail).toBeLessThan(0.05)
  })
})
