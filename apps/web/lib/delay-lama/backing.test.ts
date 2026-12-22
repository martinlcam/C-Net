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
import {
  bandpass,
  highpass,
  KICK_BANDS,
  KICK_WINDOW,
  lowpass,
  renderExport,
  rmsDb,
} from "./render.test-util"
import { backingEvents, type Song, songFrames, stepSeconds } from "./song"

const SR = 48000

function render(events: Parameters<BackingSynth["schedule"]>[0][], frames: number, sr = SR) {
  const b = new BackingSynth(sr)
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
function crossingsHz(x: ArrayLike<number>, a: number, b: number) {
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

  // was "from above 250 Hz through 150 towards 50", when the sweep began at 280 Hz
  test("the kick drops in pitch, from a click in the kHz through its knock to 50 Hz", () => {
    const { l } = render([{ kind: "kick", frame: 0, level: 1 }], SR)
    const click = crossingsHz(l, 0, 0.002 * SR)
    const high = crossingsHz(l, 0.004 * SR, 0.012 * SR)
    const knock = crossingsHz(l, 0.017 * SR, 0.032 * SR)
    const body = crossingsHz(l, 0.04 * SR, 0.07 * SR)
    const late = crossingsHz(l, 0.08 * SR, 0.16 * SR)
    expect(click).toBeGreaterThan(2000)
    expect(high).toBeGreaterThan(500)
    expect(high).toBeLessThan(2000)
    expect(knock).toBeGreaterThan(200)
    expect(knock).toBeLessThan(500)
    expect(body).toBeGreaterThan(60)
    expect(body).toBeLessThan(120)
    expect(late).toBeGreaterThan(40)
    expect(late).toBeLessThan(60)
  })

  test("the bass plays its note's pitch, then lets go", () => {
    // E2, 82.4 Hz: under its buzz, the sine's crossings
    const { l: all } = render(
      [
        { kind: "bassOn", frame: 0, note: 40, level: 1 },
        { kind: "bassOff", frame: SR / 2 },
      ],
      SR
    )
    const l = lowpass(all, 120, SR)
    expect(Math.abs(crossingsHz(l, 0.1 * SR, 0.4 * SR) - 82.4)).toBeLessThan(4)
    expect(peak(all, SR / 2 + 0.04 * SR, SR)).toBe(0)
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

/*
 * A laptop's speakers play next to nothing under about 200 Hz and a phone's under about 400, so
 * a 4th-order high-pass at each stands in for them. The kick and bass used to sit almost wholly
 * under 100 Hz and went unheard on both. WAS is what the first voices measured, at level 1 and
 * 48 kHz: the kick was a 150 to 48 Hz sine with a 1 ms click, the bass a sine with a saw under a
 * 280 Hz low-pass. Its over200 and over400 are the loudest 10 ms above each; the kick is no
 * longer held to those, see KICK_WAS.
 */
const WAS = {
  kick: { under120: -22.2 },
  bassE1: { over200: -41.1, over400: -50.7, under120: -26.3 },
  bassE2: { over200: -38.1, over400: -47.8, under120: -25.6 },
}
/*
 * The kick after that was a 280 to 48 Hz sweep with 6 ms of noise at 2 kHz, judged by its
 * loudest 10 ms, and by that it stood level with the monk; on a laptop it still was not heard.
 * Its 60 ms of energy in each band is what it was heard by, or not: at level 1 and 48 kHz, in
 * dBFS, the knock (200 to 500 Hz), the click's body (500 Hz to 2 kHz) and its top (2 to 6 kHz).
 */
const KICK_WAS = [-24.7, -36.9, -40.0]
const E1 = 28
const E2 = 40

describe.each([48000, 44100])("the backing on small speakers, at %d Hz", (sr) => {
  const kick = render([{ kind: "kick", frame: 0, level: 1 }], sr / 2, sr).l
  const bass = (note: number) => render([{ kind: "bassOn", frame: 0, note, level: 1 }], sr, sr).l
  const bassOver = (note: number, fc: number) => rmsDb(highpass(bass(note), fc, sr), sr / 2, sr)
  const kickIn = ([lo, hi]: readonly [number, number], from: number, to: number) =>
    rmsDb(bandpass(kick, lo, hi, sr), from * sr, to * sr)

  // was "the kick's hit carries above 200 Hz and above 400 Hz, some 8 dB more than it did", by
  // its loudest 10 ms, and capped 10 dB over the first kick
  test("the kick has 60 ms of energy in every band a small speaker plays, far more than it did", () => {
    const now = KICK_BANDS.map((b) => kickIn(b, 0, KICK_WINDOW))
    expect(now[0]).toBeGreaterThan(KICK_WAS[0] + 4)
    expect(now[1]).toBeGreaterThan(KICK_WAS[1] + 18)
    expect(now[2]).toBeGreaterThan(KICK_WAS[2] + 18)
    // and no louder than this: it is still a kick under the monk
    now.forEach((v, i) => {
      expect(v).toBeLessThan([-16, -14, -18][i])
    })
  })

  // was "the kick's beater rings a few ms around 2 kHz, then leaves the body alone": the beater
  // was noise; now the click is the top of the sweep
  test("the kick's click, then its knock, each some tens of ms long, then only the body", () => {
    const [knock, body, top] = KICK_BANDS
    // the top in the first 10 ms, the click's body to 20 ms, the knock from 10 to 40 ms
    expect(kickIn(top, 0, 0.01)).toBeGreaterThan(-15)
    expect(kickIn(body, 0, 0.02)).toBeGreaterThan(-14)
    expect(kickIn(knock, 0.01, 0.04)).toBeGreaterThan(-18)
    // the knock comes after the click, and all of it is over by 60 ms
    expect(kickIn(knock, 0, 0.01)).toBeLessThan(kickIn(knock, 0.01, 0.04) - 15)
    expect(kickIn(top, 0.03, 0.06)).toBeLessThan(kickIn(top, 0, 0.01) - 40)
    expect(kickIn(body, 0.04, 0.06)).toBeLessThan(kickIn(body, 0, 0.02) - 25)
    expect(kickIn(knock, 0.06, 0.1)).toBeLessThan(kickIn(knock, 0.01, 0.04) - 25)
  })

  test("the bass's notes carry above 200 Hz and above 400 Hz, where they had next to nothing", () => {
    expect(bassOver(E1, 200)).toBeGreaterThan(WAS.bassE1.over200 + 13)
    expect(bassOver(E1, 400)).toBeGreaterThan(WAS.bassE1.over400 + 20)
    expect(bassOver(E2, 200)).toBeGreaterThan(WAS.bassE2.over200 + 13)
    expect(bassOver(E2, 400)).toBeGreaterThan(WAS.bassE2.over400 + 20)
  })

  test("both keep the low end they had, within 2 dB", () => {
    const under = (x: Float32Array, a: number, b: number) => rmsDb(lowpass(x, 120, sr), a, b)
    expect(Math.abs(under(kick, 0, 0.2 * sr) - WAS.kick.under120)).toBeLessThan(2)
    expect(Math.abs(under(bass(E1), sr / 2, sr) - WAS.bassE1.under120)).toBeLessThan(2)
    expect(Math.abs(under(bass(E2), sr / 2, sr) - WAS.bassE2.under120)).toBeLessThan(2)
  })

  test("neither comes near clipping at full level, alone or together", () => {
    // the kick's attack is raised to 0.38 (its peak was 0.31): its level is in its knock
    expect(peak(kick, 0, kick.length)).toBeLessThan(0.4)
    for (let note = 24; note <= 40; note++) expect(peak(bass(note), 0, sr)).toBeLessThan(0.3)
  })

  test("what is left of the bass above 400 Hz still gives its pitch: E1, D sharp, D", () => {
    for (const note of [E1, 27, 26]) {
      const x = highpass(bass(note), 400, sr).subarray(sr / 2, sr)
      // the lag the signal repeats at, among the periods of 30 to 70 Hz
      let best = 0
      let at = 0
      for (let lag = Math.floor(sr / 70); lag <= Math.ceil(sr / 30); lag++) {
        let c = 0
        for (let i = 0; i + lag < x.length; i++) c += x[i] * x[i + lag]
        c /= x.length - lag
        if (c > best) {
          best = c
          at = lag
        }
      }
      const want = 440 * 2 ** ((note - 69) / 12)
      expect(Math.abs(sr / at / want - 1)).toBeLessThan(0.01)
    }
  })

  test("the pump ducks the buzz with the rest of the bass", () => {
    const held: BackingEvent[] = [{ kind: "bassOn", frame: 0, note: E1, level: 1 }]
    const depth = 0.92
    const buzz = (events: BackingEvent[]) => highpass(render(events, 2 * sr, sr).l, 400, sr)
    const dry = buzz(held)
    const wet = buzz([...held, { kind: "pump", frame: sr, depth }])
    const dip = (a: number, b: number) =>
      rmsDb(wet, sr + a * sr, sr + b * sr) - rmsDb(dry, sr + a * sr, sr + b * sr)
    expect(Math.abs(dip(0.02, 0.1) - 20 * Math.log10(1 - depth))).toBeLessThan(1)
    expect(Math.abs(dip(0.3, 0.45))).toBeLessThan(0.1)
  })
})

describe("the backing at 44.1 and 48 kHz", () => {
  test("sounds the same: its levels in each band agree within half a dB", () => {
    const at = (sr: number) => {
      const kick = render([{ kind: "kick", frame: 0, level: 1 }], sr / 2, sr).l
      const bass = render([{ kind: "bassOn", frame: 0, note: E1, level: 1 }], sr, sr).l
      return [
        rmsDb(lowpass(kick, 120, sr), 0, 0.2 * sr),
        ...KICK_BANDS.map(([lo, hi]) => rmsDb(bandpass(kick, lo, hi, sr), 0, KICK_WINDOW * sr)),
        rmsDb(lowpass(bass, 120, sr), sr / 2, sr),
        rmsDb(highpass(bass, 200, sr), sr / 2, sr),
        rmsDb(highpass(bass, 400, sr), sr / 2, sr),
        rmsDb(highpass(bass, 1000, sr), sr / 2, sr),
      ]
    }
    const a = at(48000)
    const b = at(44100)
    a.forEach((v, i) => {
      expect(Math.abs(v - b[i])).toBeLessThan(0.5)
    })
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
