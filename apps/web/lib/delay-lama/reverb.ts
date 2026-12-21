/*
 * The piano roll's reverb: a small stereo room after the monk, the page's own code and not
 * MonkSynth's. It is a send: the monk's output goes in and the wet signal is added over him, so
 * with amount 0 nothing changes. The kick and the bass are added after it and get none.
 *
 * The design is Freeverb's (Jezar at Dreampoint, public domain): eight lowpass-feedback combs
 * in parallel and four allpasses in series per side, the right side's delays 23 samples longer
 * so the two sides decorrelate. Unlike Freeverb, each comb's feedback is set from a decay time
 * (RT60, the seconds the tail takes to fall 60 dB) rather than a room size, and a few early
 * reflections are added: the record's tail falls about 10 dB in its first 100 ms before it
 * settles into its slow decay, which the combs alone do not do.
 */

export type ReverbSettings = {
  /** how much of the reverb is heard, 0 (off) to 1 */
  amount: number
  /** RT60 of the tail, in seconds */
  decay: number
  /** 0 dark to 1 bright: how little the tail's highs are damped */
  tone: number
}

export const MIN_DECAY = 0.3
export const MAX_DECAY = 6
export const REVERB_OFF: ReverbSettings = { amount: 0, decay: 1.5, tone: 0.5 }

/** Freeverb's tunings, in samples at 44.1 kHz */
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]
const ALLPASSES = [556, 441, 341, 225]
const SPREAD = 23
const ALLPASS_FEEDBACK = 0.5
/** the combs' input level, Freeverb's fixedgain */
const INPUT_GAIN = 0.015
/** the wet level at amount 1 */
const WET_GAIN = 0.75
/** the send is high-passed here, as the record's tail carries little under the voice */
const SEND_HIGHPASS = 350
/** the early reflections, in ms and gain, a little different per side */
const EARLY_L: ReadonlyArray<readonly [number, number]> = [
  [7, 0.42],
  [13, 0.33],
  [19, 0.3],
  [29, 0.24],
  [41, 0.19],
  [53, 0.15],
  [67, 0.11],
  [83, 0.08],
]
const EARLY_R: ReadonlyArray<readonly [number, number]> = [
  [9, 0.4],
  [15, 0.34],
  [23, 0.28],
  [31, 0.23],
  [43, 0.18],
  [57, 0.14],
  [71, 0.1],
  [89, 0.07],
]
/** how loud the early reflections are against the combs' tail */
const EARLY_GAIN = 2

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Settings mended to their ranges; anything not a number falls back to the off settings. */
export function normalizeReverb(r: Partial<ReverbSettings>): ReverbSettings {
  const num = (x: unknown, fallback: number) =>
    typeof x === "number" && Number.isFinite(x) ? x : fallback
  return {
    amount: clamp(num(r.amount, REVERB_OFF.amount), 0, 1),
    decay: clamp(num(r.decay, REVERB_OFF.decay), MIN_DECAY, MAX_DECAY),
    tone: clamp(num(r.tone, REVERB_OFF.tone), 0, 1),
  }
}

class Comb {
  private buf: Float32Array
  private i = 0
  private store = 0
  feedback = 0
  damp = 0

  constructor(readonly size: number) {
    this.buf = new Float32Array(size)
  }

  process(x: number): number {
    const y = this.buf[this.i]
    this.store = y * (1 - this.damp) + this.store * this.damp
    this.buf[this.i] = x + this.store * this.feedback
    if (++this.i >= this.size) this.i = 0
    return y
  }

  clear(): void {
    this.buf.fill(0)
    this.store = 0
  }
}

class Allpass {
  private buf: Float32Array
  private i = 0

  constructor(readonly size: number) {
    this.buf = new Float32Array(size)
  }

  process(x: number): number {
    const b = this.buf[this.i]
    this.buf[this.i] = x + b * ALLPASS_FEEDBACK
    if (++this.i >= this.size) this.i = 0
    return b - x
  }

  clear(): void {
    this.buf.fill(0)
  }
}

/** A tapped delay line for the early reflections. */
class Early {
  private buf: Float32Array
  private i = 0
  private taps: Int32Array
  private gains: Float32Array

  constructor(sampleRate: number, taps: ReadonlyArray<readonly [number, number]>) {
    this.taps = Int32Array.from(taps, ([ms]) => Math.round((ms / 1000) * sampleRate))
    this.gains = Float32Array.from(taps, ([, g]) => g)
    this.buf = new Float32Array(Math.max(...this.taps) + 1)
  }

  process(x: number): number {
    const n = this.buf.length
    this.buf[this.i] = x
    let y = 0
    for (let k = 0; k < this.taps.length; k++) {
      let j = this.i - this.taps[k]
      if (j < 0) j += n
      y += this.buf[j] * this.gains[k]
    }
    if (++this.i >= n) this.i = 0
    return y
  }

  clear(): void {
    this.buf.fill(0)
  }
}

export class Reverb {
  private settings: ReverbSettings = { ...REVERB_OFF }
  private combsL: Comb[]
  private combsR: Comb[]
  private allpassL: Allpass[]
  private allpassR: Allpass[]
  private earlyL: Early
  private earlyR: Early
  private wet = 0
  private hpA: number
  private hpLow = 0
  /** whether anything may still ring: false once cleared at amount 0 */
  private live = false

  constructor(readonly sampleRate: number) {
    const scale = sampleRate / 44100
    const len = (n: number) => Math.max(1, Math.round(n * scale))
    this.combsL = COMBS.map((n) => new Comb(len(n)))
    this.combsR = COMBS.map((n) => new Comb(len(n + SPREAD)))
    this.allpassL = ALLPASSES.map((n) => new Allpass(len(n)))
    this.allpassR = ALLPASSES.map((n) => new Allpass(len(n + SPREAD)))
    this.earlyL = new Early(sampleRate, EARLY_L)
    this.earlyR = new Early(sampleRate, EARLY_R)
    this.hpA = 1 - Math.exp((-2 * Math.PI * SEND_HIGHPASS) / sampleRate)
  }

  get current(): ReverbSettings {
    return { ...this.settings }
  }

  /** New settings, from the next frame on. Turning it off clears the tail. */
  set(next: Partial<ReverbSettings>): void {
    const s = normalizeReverb({ ...this.settings, ...next })
    this.settings = s
    const damp = 0.05 + 0.65 * (1 - s.tone)
    for (const c of [...this.combsL, ...this.combsR]) {
      // the gain that brings a loop of this length down 60 dB in the decay time
      c.feedback = 10 ** ((-3 * c.size) / (s.decay * this.sampleRate))
      c.damp = damp
    }
    this.wet = s.amount * WET_GAIN
    if (s.amount === 0) this.clear()
  }

  clear(): void {
    if (!this.live) return
    for (const x of [...this.combsL, ...this.combsR, ...this.allpassL, ...this.allpassR]) x.clear()
    this.earlyL.clear()
    this.earlyR.clear()
    this.hpLow = 0
    this.live = false
  }

  /*
   * Add the reverb of n frames of the outputs into them, from offset. At amount 0 it does nothing
   * at all, so the output is the same, sample for sample, as with no reverb.
   */
  process(outL: Float32Array, outR: Float32Array, n: number, offset = 0): void {
    if (this.wet === 0) return
    this.live = true
    const stereo = outR !== outL
    for (let i = offset; i < offset + n; i++) {
      const mono = (outL[i] + (stereo ? outR[i] : outL[i])) * 0.5
      this.hpLow += this.hpA * (mono - this.hpLow)
      const x = mono - this.hpLow
      const input = x * INPUT_GAIN
      let l = 0
      let r = 0
      for (const c of this.combsL) l += c.process(input)
      for (const c of this.combsR) r += c.process(input)
      for (const a of this.allpassL) l = a.process(l)
      for (const a of this.allpassR) r = a.process(r)
      l += this.earlyL.process(x) * EARLY_GAIN
      r += this.earlyR.process(x) * EARLY_GAIN
      if (stereo) {
        outL[i] += l * this.wet
        outR[i] += r * this.wet
      } else {
        outL[i] += (l + r) * 0.5 * this.wet
      }
    }
  }
}
