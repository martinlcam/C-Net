/*
 * Port of MonkSynth's dsp/voice.c (MIT, Copyright (c) 2026 Jonathan Taylor). See ../../LICENSE.
 *
 * FOF (formant-wave-function) vocal synthesis, after Xavier Rodet (IRCAM). The voice emits a
 * stream of short grains (three damped formant sinusoids plus breath noise) that overlap-add into
 * a circular buffer at the rate of the fundamental. Vowels come from a cubic spline across the
 * formant frequencies of [a, e, i, o, u].
 */
import {
  clampf,
  FORMANT_BW,
  type FofTables,
  getTables,
  grainPeriod,
  hzToNote,
  lookupFormant,
  MAX_GRAIN,
  MAX_PITCH_HZ,
  MIN_PITCH_HZ,
  NUM_FORMANTS,
  pitchAmplitude,
  SINE_TBL_SIZE,
  sanitizeSampleRate,
} from "./tables"

export const OVERLAP_BUF_SIZE = 10240
const ASPIRATION_AMP_DEFAULT = 0.5
const ENV_ANTICLICK = 0.003 // minimum ramp to prevent clicks (~3 ms)
const RAMP_TICKS = 10

export const ENV_IDLE = 0
export const ENV_ATTACK = 1
export const ENV_DECAY = 2
export const ENV_SUSTAIN = 3
export const ENV_RELEASE = 4

export class MonkVoice {
  sampleRate: number
  tables: FofTables

  active = false
  currentPitch: number // MIDI note space
  targetPitch: number
  pitchBendOffset = 0 // semitones, [-12, 12]

  glideParam = 0
  minGlide = 0 // minimum glide for XY pad smoothing, independent of the knob

  // Linear ramp state (the original's 10-tick ramp)
  pitchStep = 0
  pitchRampTicks = 0
  vowelStep = 0
  vowelRampTicks = 0
  rampCounter: number
  rampPeriod: number

  vibratoPhase = 0
  vibratoDepth = 0
  vibratoRate = 0.5
  randomJitter = 4
  jitterCounter = 0
  jitterPeriod = 4586
  srPerVibTbl: number
  rngState = 12345

  overlapBuf = new Float32Array(OVERLAP_BUF_SIZE)
  overlapWritePos = 0
  overlapReadPos = 0
  overlapOffset = 0

  grain = new Float32Array(MAX_GRAIN)
  grainLen: number
  currentVowel = 0.5
  targetVowel = 0.5
  currentVoice = 0.5
  aspirationAmp = ASPIRATION_AMP_DEFAULT
  grainDirty = true

  envStage = ENV_IDLE
  envLevel = 0
  envAttack = 0
  envDecay = 0
  envSustain = 1
  envRelease = 0

  constructor(sampleRateIn: number) {
    const sr = sanitizeSampleRate(sampleRateIn)
    this.sampleRate = sr
    this.tables = getTables(sr)
    this.grainLen = this.tables.grainLen
    this.currentPitch = hzToNote(220)
    this.targetPitch = hzToNote(220)
    this.srPerVibTbl = sr / SINE_TBL_SIZE
    this.rampPeriod = Math.trunc(sr * 0.01) // ~10 ms between ticks
    this.rampCounter = this.rampPeriod
  }

  setSampleRate(sampleRateIn: number) {
    const sr = sanitizeSampleRate(sampleRateIn)
    this.sampleRate = sr
    this.tables = getTables(sr)
    this.grainLen = this.tables.grainLen
    this.srPerVibTbl = sr / SINE_TBL_SIZE
    const jp = Math.trunc((sr / 44100) * 4586)
    this.jitterPeriod = jp > 0 ? jp : 1
    this.grainDirty = true
  }

  reset() {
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

  /** LCG pseudorandom in [0, 1): the same seed always gives the same vibrato jitter. */
  private nextRand(): number {
    this.rngState = (Math.imul(this.rngState, 1103515245) + 12345) >>> 0
    return ((this.rngState >>> 16) & 0x7fff) / 32768
  }

  private hasEnvelope(): boolean {
    return this.envAttack > 0 || this.envDecay > 0 || this.envSustain < 1 || this.envRelease > 0
  }

  private envTick(): number {
    switch (this.envStage) {
      case ENV_ATTACK: {
        this.envLevel += 1 / (Math.max(this.envAttack, ENV_ANTICLICK) * this.sampleRate)
        if (this.envLevel >= 1) {
          this.envLevel = 1
          this.envStage = this.envDecay > 0 ? ENV_DECAY : ENV_SUSTAIN
        }
        break
      }
      case ENV_DECAY: {
        const rate = this.envDecay > 0 ? 1 / (this.envDecay * this.sampleRate) : 1
        this.envLevel -= rate * (1 - this.envSustain)
        if (this.envLevel <= this.envSustain) {
          this.envLevel = this.envSustain
          this.envStage = ENV_SUSTAIN
        }
        break
      }
      case ENV_RELEASE: {
        this.envLevel -= 1 / (Math.max(this.envRelease, ENV_ANTICLICK) * this.sampleRate)
        if (this.envLevel <= 0) {
          this.envLevel = 0
          this.envStage = ENV_IDLE
          this.active = false
        }
        break
      }
      default:
        break
    }
    return this.envLevel
  }

  /**
   * Two portamento modes, as in the original. XY pad (minGlide > 0): a 10-tick decimated linear
   * ramp, one tick per ~10 ms. MIDI notes (minGlide = 0): per-sample constant-rate slew of
   * 12 semitones per second scaled by the glide parameter, snapping within 0.2 semitones.
   */
  private applyPortamento() {
    if (this.minGlide > 0.001) {
      this.rampCounter--
      if (this.rampCounter > 0) return
      this.rampCounter = this.rampPeriod
      if (this.pitchRampTicks > 0) {
        this.pitchRampTicks--
        this.currentPitch += this.pitchStep
        if (this.pitchRampTicks === 0) this.currentPitch = this.targetPitch
      }
      if (this.vowelRampTicks > 0) {
        this.vowelRampTicks--
        this.currentVowel += this.vowelStep
        if (this.vowelRampTicks === 0) this.currentVowel = this.targetVowel
      }
    } else if (this.glideParam > 0.001) {
      const diff = this.targetPitch - this.currentPitch
      const rate = 12 / ((this.glideParam + 0.01) * this.sampleRate)
      if (diff > 0.2) this.currentPitch += rate
      else if (diff < -0.2) this.currentPitch -= rate
      else this.currentPitch = this.targetPitch
      this.currentVowel = this.targetVowel
    } else {
      this.currentPitch = this.targetPitch
      this.currentVowel = this.targetVowel
    }
  }

  /** Sine LFO with random jitter on its rate; a semitone offset. Never fully still, even at 0. */
  private computeVibrato(): number {
    const rateScale = 4 ** (this.vibratoRate * 2 - 1)
    const rate = (this.vibratoDepth * 0.2 + 1) * this.randomJitter * rateScale
    this.vibratoPhase += rate / this.srPerVibTbl

    if (!(this.vibratoPhase < SINE_TBL_SIZE)) {
      this.vibratoPhase = this.vibratoPhase % SINE_TBL_SIZE
      if (!(this.vibratoPhase >= 0)) this.vibratoPhase = 0
    }

    this.jitterCounter++
    if (this.jitterCounter >= this.jitterPeriod) {
      this.jitterCounter = 0
      this.randomJitter = this.nextRand() * 2 + 5
    }

    const idx = Math.trunc(this.vibratoPhase) % SINE_TBL_SIZE
    return (this.vibratoDepth + 0.2) * this.tables.sine[idx]
  }

  /**
   * One grain: three damped formant sinusoids plus breath noise under the cosine window. The
   * voice parameter scales every formant (0.75 baritone, 1.0 normal, 1.25 soprano).
   */
  private computeGrain() {
    const n = this.grainLen
    const t = this.tables
    const formantScale = this.currentVoice * 0.5 + 0.75
    const sr = this.sampleRate
    const decayLen = n * 4
    const freqs: number[] = []
    for (let f = 0; f < NUM_FORMANTS; f++)
      freqs.push(lookupFormant(t.formant[f], this.currentVowel) * formantScale)

    for (let i = 0; i < n; i++) {
      const time = i / sr
      let sample = 0
      for (let f = 0; f < NUM_FORMANTS; f++) {
        const sineIdx = Math.floor(freqs[f] * time * SINE_TBL_SIZE) % SINE_TBL_SIZE
        const decayIdx = Math.floor((FORMANT_BW[f] * i) / 50)
        const decay = decayIdx < decayLen ? t.expDecay[decayIdx] : 0
        sample += t.sine[sineIdx] * decay
      }
      sample += t.aspiration[i] * this.aspirationAmp
      this.grain[i] = sample * t.cosWindow[i]
    }
    this.grainDirty = false
  }

  /** Accumulate the grain into the circular overlap buffer at the current write position. */
  private overlapAdd() {
    this.overlapWritePos = (this.overlapWritePos + this.overlapOffset) % OVERLAP_BUF_SIZE
    const start = this.overlapWritePos
    for (let i = 0; i < this.grainLen; i++) {
      this.overlapBuf[(start + i) % OVERLAP_BUF_SIZE] += this.grain[i]
    }
  }

  noteOn(pitchHz: number, _velocity = 1) {
    const wasActive = this.active
    this.active = true
    this.targetPitch = hzToNote(clampf(pitchHz, MIN_PITCH_HZ, MAX_PITCH_HZ))
    if (!wasActive) {
      this.currentPitch = this.targetPitch
      this.grainDirty = true
      // Don't clear the overlap buffer: it drains by itself, and clearing pops on back-to-back notes.
      this.overlapWritePos = this.overlapReadPos
      this.overlapOffset = 0
    }
    if (this.hasEnvelope()) {
      this.envStage = ENV_ATTACK
      // envLevel is not reset: ramp from where it is so a retrigger in a release tail doesn't click.
    } else {
      this.envLevel = 1
      this.envStage = ENV_SUSTAIN
    }
  }

  noteOff() {
    if (this.hasEnvelope()) {
      this.envStage = ENV_RELEASE // always ramp: envTick applies a 3 ms minimum
    } else {
      this.active = false
      this.envStage = ENV_IDLE
      this.envLevel = 0
    }
  }

  /** Active during the release tail too: it is still producing sound. */
  isActive(): boolean {
    return this.active || this.envStage === ENV_RELEASE
  }

  setPitchDirect(hz: number) {
    const note = hzToNote(clampf(hz, MIN_PITCH_HZ, MAX_PITCH_HZ))
    this.targetPitch = note
    this.currentPitch = note
  }

  private rampTicks(): number {
    const eff = this.glideParam > this.minGlide ? this.glideParam : this.minGlide
    if (eff < 0.001) return 0
    return eff > 0.5 ? RAMP_TICKS + Math.trunc((eff - 0.5) * 180) : RAMP_TICKS
  }

  /** New target pitch and a fresh ramp; the glide knob scales the tick count. */
  setPitchTarget(hz: number) {
    const target = hzToNote(clampf(hz, MIN_PITCH_HZ, MAX_PITCH_HZ))
    const n = this.rampTicks()
    if (n === 0) {
      this.currentPitch = target
      this.pitchRampTicks = 0
    } else {
      this.pitchStep = (target - this.currentPitch) / n
      this.pitchRampTicks = n
    }
    this.targetPitch = target
  }

  setVowel(vowel: number) {
    const target = clampf(vowel, 0, 1)
    const n = this.rampTicks()
    if (n === 0) {
      this.currentVowel = target
      this.vowelRampTicks = 0
    } else {
      this.vowelStep = (target - this.currentVowel) / n
      this.vowelRampTicks = n
    }
    this.targetVowel = target
  }

  setVoice(v: number) {
    this.currentVoice = clampf(v, 0, 1)
  }
  setGlide(v: number) {
    this.glideParam = clampf(v, 0, 1)
  }
  setVibrato(v: number) {
    this.vibratoDepth = clampf(v, 0, 1)
  }
  setVibratoRate(v: number) {
    this.vibratoRate = clampf(v, 0, 1)
  }
  setPitchBend(semitones: number) {
    this.pitchBendOffset = clampf(semitones, -12, 12)
  }
  setAspiration(v: number) {
    this.aspirationAmp = clampf(v, 0, 1)
  }
  setAttack(s: number) {
    this.envAttack = s
  }
  setDecay(s: number) {
    this.envDecay = s
  }
  setSustain(v: number) {
    this.envSustain = clampf(v, 0, 1)
  }
  setRelease(s: number) {
    this.envRelease = s
  }

  amplitude(): number {
    return pitchAmplitude(this.currentPitch)
  }

  process(output: Float32Array, n: number) {
    const hasEnvelope = this.hasEnvelope() || this.envStage === ENV_RELEASE

    // Pass 1: trigger grains into the overlap buffer while active or releasing.
    for (let i = 0; i < n; i++) {
      if (this.active || this.envStage === ENV_RELEASE) {
        this.applyPortamento()
        const vib = this.computeVibrato()
        const pitch = this.currentPitch + this.pitchBendOffset + vib
        const period = Math.trunc(grainPeriod(this.sampleRate, pitch))
        if (this.overlapOffset >= period || this.grainDirty) {
          this.computeGrain()
          this.overlapAdd()
          this.overlapOffset = 0
        }
      }
      this.overlapOffset++
    }

    // Pass 2: read from the overlap buffer, applying the envelope.
    while (this.overlapReadPos >= OVERLAP_BUF_SIZE) this.overlapReadPos -= OVERLAP_BUF_SIZE
    for (let i = 0; i < n; i++) {
      let sample = this.overlapBuf[this.overlapReadPos]
      this.overlapBuf[this.overlapReadPos] = 0
      this.overlapReadPos = (this.overlapReadPos + 1) % OVERLAP_BUF_SIZE
      if (hasEnvelope) sample *= this.envTick()
      output[i] = sample
    }
  }
}
