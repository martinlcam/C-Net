/*
 * One FOF (formant-wave-function) voice: a TypeScript port of MonkSynth's dsp/voice.c
 * (https://github.com/JonET/monksynth, MIT, Copyright (c) 2026 Jonathan Taylor; see LICENSE
 * beside this file).
 *
 * The voice writes a stream of short grains, each three damped sinusoids at the formant
 * frequencies plus a breathy aspiration burst, into a circular buffer, one grain per pitch
 * period. The vowel moves the formants along Catmull-Rom splines through five vowels. The
 * algorithm is attributed to Xavier Rodet (IRCAM).
 *
 * The port keeps the C's arithmetic, table sizes, truncations and quantisations, and its float
 * precision: every float operation of the C is rounded to single precision with Math.fround
 * (f below), in the C's order, so the port follows the plugin sample for sample rather than
 * drifting off where a float rounding flips a truncated index. The libm calls (sinf, expf,
 * powf, log2f) are the double ones rounded to float, which can differ from a libm's float
 * result in the last bit. Tables that depend only on the sample rate are built once per rate
 * and shared by every voice instead of copied into each.
 */

export const OVERLAP_BUF_SIZE = 10240
export const NUM_FORMANTS = 3
export const SPLINE_TBL_SIZE = 1280
export const SINE_TBL_SIZE = 1024
/** 192000 * 0.02: the grain is clamped to this above 192 kHz */
export const MAX_GRAIN = 3840

const MIN_SAMPLE_RATE = 1000
const MAX_SAMPLE_RATE = 768000

/** Rates outside 1 kHz to 768 kHz, and NaN, fall back to 44.1 kHz. */
export function sanitizeSampleRate(sr: number): number {
  return sr >= MIN_SAMPLE_RATE && sr <= MAX_SAMPLE_RATE ? sr : 44100
}

/** round to float, as every float operation in the C does */
const f = Math.fround

// M_PI and 2*M_PI as the C writes them, rounded to float
const PI = f(Math.PI)
const TAU = f(2 * Math.PI)

const SPLINE_SEG_SIZE = 320
/** frequency of MIDI note 0 (C-1) */
const PITCH_TABLE_BASE = f(8.175799)
const GRAIN_DURATION = f(0.02)
const ASPIRATION_AMP_DEFAULT = 0.5
/** period factors for the ~4951 Hz and ~3802 Hz breath components */
const ASPIRATION_PERIOD1 = f(0.000202)
const ASPIRATION_PERIOD2 = f(0.000263)
/** minimum envelope ramp, against clicks (~3 ms) */
const ENV_ANTICLICK = f(0.003)
const RAMP_TICKS = 10
const F_0_001 = f(0.001)
const F_0_01 = f(0.01)
const F_0_2 = f(0.2)
const F_MINUS_1_72 = f(-1 / 72)
const F_0_1 = f(0.1)

/** Formant centre frequencies (Hz) at the five vowels [a, e, i, o, u] */
export const FORMANT_FREQS: readonly (readonly number[])[] = [
  [280, 450, 800, 350, 270],
  [600, 800, 1150, 2000, 2140],
  [2240, 2830, 2900, 2800, 2950],
]

/** Formant bandwidths: how fast each formant's sinusoid decays within a grain */
export const FORMANT_BW: readonly number[] = [32.5, 47.5, 62.5]

const MIN_PITCH_HZ = 8
const MAX_PITCH_HZ = 20000

/** NaN-safe: NaN fails both comparisons and maps to lo, as in the C. */
export function clampf(x: number, lo: number, hi: number): number {
  return x > lo ? (x < hi ? x : hi) : lo
}

export function noteToHz(note: number): number {
  return f(440 * f(2 ** f(f(note - 69) / 12)))
}

export function hzToNote(hz: number): number {
  return f(f(12 * f(Math.log2(f(hz / 440)))) + 69)
}

export function midiNoteToFreq(note: number): number {
  return noteToHz(note)
}

export const EnvStage = { Idle: 0, Attack: 1, Decay: 2, Sustain: 3, Release: 4 } as const
export type EnvStage = (typeof EnvStage)[keyof typeof EnvStage]

export const SINE_TBL: Float32Array = (() => {
  const t = new Float32Array(SINE_TBL_SIZE)
  for (let i = 0; i < SINE_TBL_SIZE; i++) t[i] = Math.sin(f(f(TAU * i) / SINE_TBL_SIZE))
  return t
})()

/* Catmull-Rom spline across the five vowel points, endpoints doubled so the curve passes
 * through all five. */
export const FORMANT_TBL: readonly Float32Array[] = FORMANT_FREQS.map((pts) => {
  const tbl = new Float32Array(SPLINE_TBL_SIZE)
  const padded = [pts[0], pts[0], pts[1], pts[2], pts[3], pts[4], pts[4]]
  for (let seg = 0; seg < 4; seg++) {
    const p0 = padded[seg]
    const p1 = padded[seg + 1]
    const p2 = padded[seg + 2]
    const p3 = padded[seg + 3]
    for (let i = 0; i < SPLINE_SEG_SIZE; i++) {
      const t = f(i / SPLINE_SEG_SIZE)
      const t2 = f(t * t)
      const t3 = f(t2 * t)
      // the control points are whole numbers, so the coefficients are exact in float
      const a = 2 * p1
      const b = f((-p0 + p2) * t)
      const c = f((2 * p0 - 5 * p1 + 4 * p2 - p3) * t2)
      const d = f((-p0 + 3 * p1 - 3 * p2 + p3) * t3)
      tbl[seg * SPLINE_SEG_SIZE + i] = 0.5 * f(f(f(a + b) + c) + d)
    }
  }
  return tbl
})

export type RateTables = {
  sampleRate: number
  grainLen: number
  cosWindow: Float32Array
  expDecay: Float32Array
  aspiration: Float32Array
}

/** The window, decay and aspiration tables are sized for 192 kHz; above it the grain is cut. */
export function grainLenFor(sampleRate: number): number {
  const len = Math.trunc(f(sampleRate * GRAIN_DURATION))
  return len > MAX_GRAIN ? MAX_GRAIN : len
}

const tableCache = new Map<number, RateTables>()

/*
 * Grain envelope: short cosine attack, flat, cosine release that does not reach zero. The
 * exponential decay table is four grains long, for the formant bandwidths to index into.
 * Aspiration is two inharmonic damped sinusoids.
 */
export function rateTables(sampleRate: number): RateTables {
  const cached = tableCache.get(sampleRate)
  if (cached) return cached
  const sr = sampleRate
  const n = grainLenFor(sr)
  const cosWindow = new Float32Array(MAX_GRAIN)
  const expDecay = new Float32Array(MAX_GRAIN * 4)
  const aspiration = new Float32Array(MAX_GRAIN)

  const attackLen = Math.trunc(f(sr * f(0.0018)))
  const releaseStart = Math.trunc(f(sr * f(0.013)))
  const releaseLen = Math.trunc(f(sr * f(0.007)))
  for (let i = 0; i < n; i++) cosWindow[i] = 1
  for (let i = 0; i < attackLen && i < n; i++)
    cosWindow[i] = 0.5 * f(1 - f(Math.cos(f(f(PI * i) / attackLen))))
  for (let i = releaseStart; i < n; i++)
    cosWindow[i] = 0.5 * f(1 - f(Math.cos(f(f(PI * (releaseLen + i)) / releaseLen))))

  const bw = f(50 * PI)
  for (let i = 0; i < n * 4; i++) expDecay[i] = Math.exp(f(f(-bw * i) / sr))

  const p1 = f(sr * ASPIRATION_PERIOD1)
  const p2 = f(sr * ASPIRATION_PERIOD2)
  const decayLen = n * 4
  for (let i = 0; i < n; i++) {
    const s1 = f(Math.sin(f(f(TAU * i) / p1)))
    const d1Idx = Math.trunc(f(i * 3))
    const d1 = d1Idx < decayLen ? expDecay[d1Idx] : 0
    const s2 = f(Math.sin(f(f(TAU * i) / p2)))
    const d2Idx = Math.trunc(f(i * 3.5))
    const d2 = d2Idx < decayLen ? expDecay[d2Idx] : 0
    aspiration[i] = f(s1 * d1) + f(s2 * d2)
  }

  const tables = { sampleRate: sr, grainLen: n, cosWindow, expDecay, aspiration }
  tableCache.set(sampleRate, tables)
  return tables
}

/** Linear interpolation into the formant spline table. */
export function lookupFormant(formant: number, vowel: number): number {
  const pos = f(clampf(vowel, 0, 1) * (SPLINE_TBL_SIZE - 1))
  let idx = Math.trunc(pos)
  if (idx < 0) idx = 0
  if (idx > SPLINE_TBL_SIZE - 2) idx = SPLINE_TBL_SIZE - 2
  const frac = f(pos - idx)
  const tbl = FORMANT_TBL[formant]
  return f(f(tbl[idx] * f(1 - frac)) + f(tbl[idx + 1] * frac))
}

/*
 * Pitch to grain period, quantised to 32 steps per semitone. The quantisation is audible and
 * intentional: it gives the voice its stepped pitch.
 */
export function grainPeriod(sampleRate: number, midiNote: number): number {
  const internal = f(clampf(midiNote, 0, 150) - 12)
  const tableIdx = Math.trunc(f(internal * 32))
  const freq = f(f(2 ** f(tableIdx / 384)) * PITCH_TABLE_BASE)
  const period = f(sampleRate / freq)
  return period >= 1 ? period : 1
}

/* ---- The voice ---- */

export class MonkVoice {
  sampleRate = 44100
  tables!: RateTables

  active = false
  /** MIDI note space */
  currentPitch = 0
  targetPitch = 0
  /** semitones, clamped to [-12, 12] */
  pitchBendOffset = 0

  glideParam = 0
  /** minimum glide for XY pad smoothing, independent of the knob */
  minGlide = 0

  /* the original Delay Lama's 10-tick linear ramp */
  pitchStep = 0
  pitchRampTicks = 0
  vowelStep = 0
  vowelRampTicks = 0
  rampCounter = 0
  rampPeriod = 0

  vibratoPhase = 0
  vibratoDepth = 0
  vibratoRate = 0.5
  randomJitter = 4
  jitterCounter = 0
  jitterPeriod = 4586
  srPerVibTbl = 0
  /** uint32 LCG state */
  rngState = 12345

  overlapBuf = new Float32Array(OVERLAP_BUF_SIZE)
  overlapWritePos = 0
  overlapReadPos = 0
  overlapOffset = 0

  grain = new Float32Array(MAX_GRAIN)
  currentVowel = 0.5
  targetVowel = 0.5
  currentVoice = 0.5
  aspirationAmp = ASPIRATION_AMP_DEFAULT
  grainDirty = true

  envStage: EnvStage = EnvStage.Idle
  envLevel = 0
  envAttack = 0
  envDecay = 0
  envSustain = 1
  envRelease = 0

  constructor(sampleRate: number) {
    const sr = f(sanitizeSampleRate(sampleRate))
    this.sampleRate = sr
    this.tables = rateTables(sr)
    this.currentPitch = hzToNote(220)
    this.targetPitch = hzToNote(220)
    this.srPerVibTbl = f(sr / SINE_TBL_SIZE)
    this.rampPeriod = Math.trunc(f(sr * F_0_01))
    this.rampCounter = this.rampPeriod
  }

  get grainLen(): number {
    return this.tables.grainLen
  }

  setSampleRate(sampleRate: number): void {
    const sr = f(sanitizeSampleRate(sampleRate))
    this.sampleRate = sr
    this.srPerVibTbl = f(sr / SINE_TBL_SIZE)
    const jp = Math.trunc(f(f(sr / 44100) * 4586))
    this.jitterPeriod = jp > 0 ? jp : 1
    this.tables = rateTables(sr)
    this.grainDirty = true
  }

  reset(): void {
    this.active = false
    this.currentPitch = hzToNote(220)
    this.targetPitch = hzToNote(220)
    this.vibratoPhase = 0
    this.randomJitter = 4
    this.jitterCounter = 0
    this.rngState = 12345
    this.overlapBuf.fill(0)
    this.overlapWritePos = 0
    this.overlapReadPos = 0
    this.overlapOffset = 0
    this.grainDirty = true
  }

  /** LCG returning [0, 1): the same seed always gives the same jitter. */
  nextRand(): number {
    this.rngState = (Math.imul(this.rngState, 1103515245) + 12345) >>> 0
    return ((this.rngState >>> 16) & 0x7fff) / 32768
  }

  hasEnvelope(): boolean {
    return this.envAttack > 0 || this.envDecay > 0 || this.envSustain < 1 || this.envRelease > 0
  }

  /** Advance the ADSR by one sample and return its level. */
  envTick(): number {
    let rate: number
    switch (this.envStage) {
      case EnvStage.Attack:
        rate = f(1 / f(Math.max(this.envAttack, ENV_ANTICLICK) * this.sampleRate))
        this.envLevel = f(this.envLevel + rate)
        if (this.envLevel >= 1) {
          this.envLevel = 1
          this.envStage = this.envDecay > 0 ? EnvStage.Decay : EnvStage.Sustain
        }
        break
      case EnvStage.Decay:
        rate = this.envDecay > 0 ? f(1 / f(this.envDecay * this.sampleRate)) : 1
        this.envLevel = f(this.envLevel - f(rate * f(1 - this.envSustain)))
        if (this.envLevel <= this.envSustain) {
          this.envLevel = this.envSustain
          this.envStage = EnvStage.Sustain
        }
        break
      case EnvStage.Release:
        rate = f(1 / f(Math.max(this.envRelease, ENV_ANTICLICK) * this.sampleRate))
        this.envLevel = f(this.envLevel - rate)
        if (this.envLevel <= 0) {
          this.envLevel = 0
          this.envStage = EnvStage.Idle
          this.active = false
        }
        break
      default:
        break
    }
    return this.envLevel
  }

  /*
   * Two portamento modes, as in the original Delay Lama. XY pad (minGlide > 0): a 10-tick
   * linear ramp, one tick about every 10 ms. MIDI (minGlide 0): a constant per-sample slew of
   * 12 semitones a second scaled by the glide, snapping within 0.2 semitones.
   */
  applyPortamento(): void {
    if (this.minGlide > F_0_001) {
      this.rampCounter--
      if (this.rampCounter > 0) return
      this.rampCounter = this.rampPeriod
      if (this.pitchRampTicks > 0) {
        this.pitchRampTicks--
        this.currentPitch = f(this.currentPitch + this.pitchStep)
        if (this.pitchRampTicks === 0) this.currentPitch = this.targetPitch
      }
      if (this.vowelRampTicks > 0) {
        this.vowelRampTicks--
        this.currentVowel = f(this.currentVowel + this.vowelStep)
        if (this.vowelRampTicks === 0) this.currentVowel = this.targetVowel
      }
    } else if (this.glideParam > F_0_001) {
      const diff = f(this.targetPitch - this.currentPitch)
      const rate = f(12 / f(f(this.glideParam + F_0_01) * this.sampleRate))
      if (diff > F_0_2) this.currentPitch = f(this.currentPitch + rate)
      else if (diff < -F_0_2) this.currentPitch = f(this.currentPitch - rate)
      else this.currentPitch = this.targetPitch
      this.currentVowel = this.targetVowel
    } else {
      this.currentPitch = this.targetPitch
      this.currentVowel = this.targetVowel
    }
  }

  /*
   * Sine LFO with a randomly jittered rate, in semitones. Even at depth 0 a 0.2-semitone wobble
   * keeps the voice alive.
   */
  computeVibrato(): number {
    const rateScale = f(4 ** f(f(this.vibratoRate * 2) - 1))
    const rate = f(f(f(f(this.vibratoDepth * F_0_2) + 1) * this.randomJitter) * rateScale)
    this.vibratoPhase = f(this.vibratoPhase + f(rate / this.srPerVibTbl))
    if (!(this.vibratoPhase < SINE_TBL_SIZE)) {
      this.vibratoPhase = f(this.vibratoPhase % SINE_TBL_SIZE)
      if (!(this.vibratoPhase >= 0)) this.vibratoPhase = 0
    }
    this.jitterCounter++
    if (this.jitterCounter >= this.jitterPeriod) {
      this.jitterCounter = 0
      this.randomJitter = f(f(f(this.nextRand()) * 2) + 5)
    }
    const idx = Math.trunc(this.vibratoPhase) % SINE_TBL_SIZE
    return f(f(this.vibratoDepth + F_0_2) * SINE_TBL[idx])
  }

  /*
   * One grain: three damped formant sinusoids plus aspiration, under the window. The voice
   * scales every formant (0.75 baritone, 1 normal, 1.25 soprano).
   */
  computeGrain(): void {
    const { grainLen: n, cosWindow, expDecay, aspiration } = this.tables
    const sr = this.sampleRate
    const scale = f(f(this.currentVoice * 0.5) + 0.75)
    const v = this.currentVowel
    // TAU F per formant, which the C multiplies first
    const w0 = f(TAU * f(lookupFormant(0, v) * scale))
    const w1 = f(TAU * f(lookupFormant(1, v) * scale))
    const w2 = f(TAU * f(lookupFormant(2, v) * scale))
    const bw0 = FORMANT_BW[0]
    const bw1 = FORMANT_BW[1]
    const bw2 = FORMANT_BW[2]
    const decayLen = n * 4
    const asp = this.aspirationAmp
    const grain = this.grain

    for (let i = 0; i < n; i++) {
      const t = f(i / sr)
      // sine index (uint32)(phase / TAU * 1024) % 1024, decay index (uint32)(BW i / 50)
      let si = Math.trunc(f(f(f(w0 * t) / TAU) * SINE_TBL_SIZE)) % SINE_TBL_SIZE
      let d = Math.trunc(f(f(bw0 * i) / 50))
      let sample = f(SINE_TBL[si] * (d < decayLen ? expDecay[d] : 0))
      si = Math.trunc(f(f(f(w1 * t) / TAU) * SINE_TBL_SIZE)) % SINE_TBL_SIZE
      d = Math.trunc(f(f(bw1 * i) / 50))
      sample = f(sample + f(SINE_TBL[si] * (d < decayLen ? expDecay[d] : 0)))
      si = Math.trunc(f(f(f(w2 * t) / TAU) * SINE_TBL_SIZE)) % SINE_TBL_SIZE
      d = Math.trunc(f(f(bw2 * i) / 50))
      sample = f(sample + f(SINE_TBL[si] * (d < decayLen ? expDecay[d] : 0)))
      sample = f(sample + f(aspiration[i] * asp))
      grain[i] = sample * cosWindow[i]
    }
    this.grainDirty = false
  }

  /** Add the grain into the circular buffer, the samples since the last grain further on. */
  overlapAdd(): void {
    this.overlapWritePos = (this.overlapWritePos + this.overlapOffset) % OVERLAP_BUF_SIZE
    const start = this.overlapWritePos
    const n = this.tables.grainLen
    for (let i = 0; i < n; i++) {
      this.overlapBuf[(start + i) % OVERLAP_BUF_SIZE] += this.grain[i]
    }
  }

  noteOn(pitchHz: number, _velocity = 1): void {
    const wasActive = this.active
    this.active = true
    this.targetPitch = hzToNote(clampf(pitchHz, MIN_PITCH_HZ, MAX_PITCH_HZ))
    if (!wasActive) {
      this.currentPitch = this.targetPitch
      this.grainDirty = true
      // the buffer drains by itself; clearing it would pop on back-to-back notes
      this.overlapWritePos = this.overlapReadPos
      this.overlapOffset = 0
    }
    if (this.hasEnvelope()) {
      // ramp from where the level is, so a retrigger in a release tail does not click
      this.envStage = EnvStage.Attack
    } else {
      this.envLevel = 1
      this.envStage = EnvStage.Sustain
    }
  }

  noteOff(): void {
    if (this.hasEnvelope()) {
      this.envStage = EnvStage.Release
    } else {
      this.active = false
      this.envStage = EnvStage.Idle
      this.envLevel = 0
    }
  }

  /** Active during the release too: it still sounds. */
  isActive(): boolean {
    return this.active || this.envStage === EnvStage.Release
  }

  setPitchDirect(hz: number): void {
    const note = hzToNote(clampf(hz, MIN_PITCH_HZ, MAX_PITCH_HZ))
    this.targetPitch = note
    this.currentPitch = note
  }

  private rampTicks(): number {
    const eff = this.glideParam > this.minGlide ? this.glideParam : this.minGlide
    if (eff < F_0_001) return 0
    return eff > 0.5 ? RAMP_TICKS + Math.trunc(f(f(eff - 0.5) * 180)) : RAMP_TICKS
  }

  /** Set the target pitch and restart the ramp; glide above 0.5 lengthens it. */
  setPitchTarget(hz: number): void {
    const newTarget = hzToNote(clampf(hz, MIN_PITCH_HZ, MAX_PITCH_HZ))
    const n = this.rampTicks()
    if (n === 0) {
      this.currentPitch = newTarget
      this.pitchRampTicks = 0
    } else {
      this.pitchStep = f(f(newTarget - this.currentPitch) / n)
      this.pitchRampTicks = n
    }
    this.targetPitch = newTarget
  }

  setVowel(vowel: number): void {
    const newTarget = clampf(f(vowel), 0, 1)
    const n = this.rampTicks()
    if (n === 0) {
      this.currentVowel = newTarget
      this.vowelRampTicks = 0
    } else {
      this.vowelStep = f(f(newTarget - this.currentVowel) / n)
      this.vowelRampTicks = n
    }
    this.targetVowel = newTarget
  }

  setVoice(voice: number): void {
    this.currentVoice = clampf(f(voice), 0, 1)
  }
  setGlide(glide: number): void {
    this.glideParam = clampf(f(glide), 0, 1)
  }
  setVibrato(depth: number): void {
    this.vibratoDepth = clampf(f(depth), 0, 1)
  }
  setVibratoRate(rate: number): void {
    this.vibratoRate = clampf(f(rate), 0, 1)
  }
  setPitchBend(semitones: number): void {
    this.pitchBendOffset = clampf(f(semitones), -12, 12)
  }
  setAspiration(amp: number): void {
    this.aspirationAmp = clampf(f(amp), 0, 1)
  }
  setAttack(seconds: number): void {
    this.envAttack = f(seconds)
  }
  setDecay(seconds: number): void {
    this.envDecay = f(seconds)
  }
  setSustain(level: number): void {
    this.envSustain = clampf(f(level), 0, 1)
  }
  setRelease(seconds: number): void {
    this.envRelease = f(seconds)
  }

  /** Louder low, quieter high: higher pitches overlap fewer grains. */
  amplitude(): number {
    const internal = f(this.currentPitch - 12)
    return clampf(f(f(internal * F_MINUS_1_72) + 2), F_0_1, 3)
  }

  /** Render n samples into output, from offset. */
  process(output: Float32Array, n: number, offset = 0): void {
    const hasEnvelope = this.hasEnvelope() || this.envStage === EnvStage.Release
    const sr = this.sampleRate

    // pass 1: trigger grains into the overlap buffer, while active or releasing
    for (let i = 0; i < n; i++) {
      if (this.active || this.envStage === EnvStage.Release) {
        this.applyPortamento()
        const vib = this.computeVibrato()
        const pitch = f(f(this.currentPitch + this.pitchBendOffset) + vib)
        const period = Math.trunc(grainPeriod(sr, pitch))
        if (this.overlapOffset >= period || this.grainDirty) {
          this.computeGrain()
          this.overlapAdd()
          this.overlapOffset = 0
        }
      }
      this.overlapOffset++
    }

    // pass 2: read the buffer out, clearing it behind, under the envelope
    while (this.overlapReadPos >= OVERLAP_BUF_SIZE) this.overlapReadPos -= OVERLAP_BUF_SIZE
    for (let i = 0; i < n; i++) {
      let sample = this.overlapBuf[this.overlapReadPos]
      this.overlapBuf[this.overlapReadPos] = 0
      this.overlapReadPos = (this.overlapReadPos + 1) % OVERLAP_BUF_SIZE
      if (hasEnvelope) sample = f(sample * this.envTick())
      output[offset + i] = sample
    }
  }
}
