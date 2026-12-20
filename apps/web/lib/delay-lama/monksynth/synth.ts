/*
 * The engine: a TypeScript port of MonkSynth's dsp/synth.c
 * (https://github.com/JonET/monksynth, MIT, Copyright (c) 2026 Jonathan Taylor; see LICENSE).
 *
 * Glues up to ten unison voices to the stereo delay, keeps the monophonic note stack (last note
 * wins, releasing it falls back to the one before), and stages the gain.
 */

import { MonkDelay } from "./delay"
import { EnvStage, MonkVoice, midiNoteToFreq, SINE_TBL_SIZE, sanitizeSampleRate } from "./voice"

/** round to float, as the C's float arithmetic does (see voice.ts) */
const f = Math.fround

export const MAX_BUF = 8192
export const MAX_NOTES = 16
export const MAX_UNISON = 10
/** the XY pad's minimum glide, for smooth slewing under the pointer */
export const XY_PAD_GLIDE = f(0.035)

type HeldNote = { note: number; velocity: number }

/** NaN-safe: NaN maps to 0. */
function clamp01(v: number): number {
  return v > 0 ? (v < 1 ? v : 1) : 0
}

/** One-pole coefficient for ~5 ms gain smoothing, per sample. */
function gainSmoothingCoeff(sampleRate: number): number {
  if (sampleRate <= 0) return 1
  return f(1 - f(Math.exp(f(-1 / f(f(0.005) * sampleRate)))))
}

/** One unison voice's frequency, spread symmetrically in cents: -detune ... +detune. */
export function detunedHz(
  baseHz: number,
  detuneCents: number,
  voiceIdx: number,
  voiceCount: number
): number {
  if (voiceCount <= 1) return baseHz
  const offset = f(detuneCents * f(f(f(voiceIdx / (voiceCount - 1)) * 2) - 1))
  return f(baseHz * f(2 ** f(offset / 1200)))
}

export class MonkSynthEngine {
  voices: MonkVoice[] = []
  unisonCount = 1
  /** max detune spread in cents */
  unisonDetune = 0
  /** voice character spread across the unison (0-1) */
  unisonVoiceSpread = 0
  baseVoice = 0
  lastBaseHz = 0
  delay: MonkDelay
  held: HeldNote[] = []
  ccVolume = f(0.1)
  /** output level 0-1 */
  level = 1
  currentVoiceGain = 1
  targetVoiceGain = 1
  /** -1 is unset: the first chunk snaps to its target */
  currentOutGain = -1
  gainCoeff: number

  private scratchMono = new Float32Array(MAX_BUF)
  private scratchVoice = new Float32Array(MAX_BUF)
  private scratchL = new Float32Array(MAX_BUF)
  private scratchR = new Float32Array(MAX_BUF)

  constructor(sampleRate: number) {
    const sr = f(sanitizeSampleRate(sampleRate))
    this.gainCoeff = gainSmoothingCoeff(sr)
    for (let i = 0; i < MAX_UNISON; i++) {
      const v = new MonkVoice(sr)
      // stagger the vibrato and the seed so unison voices sound like separate singers
      v.vibratoPhase = f((SINE_TBL_SIZE * i) / MAX_UNISON)
      v.rngState = (12345 + i * 7919) >>> 0
      this.voices.push(v)
    }
    this.delay = new MonkDelay(sr)
    this.ccVolume = f(0.1)
    this.level = 1
    // the Rabten preset's defaults
    this.setGlide(0.5)
    this.setVowel(0.5)
    this.setVoice(0.5)
    this.delay.setMix(0.8)
  }

  setSampleRate(sampleRate: number): void {
    const sr = f(sanitizeSampleRate(sampleRate))
    this.gainCoeff = gainSmoothingCoeff(sr)
    for (const v of this.voices) v.setSampleRate(sr)
    this.delay.setSampleRate(sr)
  }

  reset(): void {
    for (const v of this.voices) v.reset()
    this.delay.reset()
    this.held = []
    this.ccVolume = f(0.1)
    this.currentVoiceGain = this.targetVoiceGain
    this.currentOutGain = -1
  }

  private removeNote(note: number): void {
    this.held = this.held.filter((h) => h.note !== note)
  }

  /** Each unison voice gets a symmetric offset from the base voice, clamped to 0-1. */
  private applyVoiceSpread(): void {
    const n = this.unisonCount
    for (let i = 0; i < n; i++) {
      let offset = 0
      if (n > 1) offset = f(this.unisonVoiceSpread * f(f(f(i / (n - 1)) * 2) - 1))
      this.voices[i].setVoice(clamp01(f(this.baseVoice + offset)))
    }
  }

  private applyUnisonDetune(baseHz: number): void {
    this.lastBaseHz = baseHz
    const n = this.unisonCount
    for (let i = 0; i < n; i++) {
      this.voices[i].noteOn(detunedHz(baseHz, this.unisonDetune, i, n), 1)
    }
  }

  noteOn(note: number, velocity = 1): void {
    // MIDI uses the portamento knob only: clear the XY pad's smoothing
    for (const v of this.voices) v.minGlide = 0
    this.removeNote(note)
    if (this.held.length < MAX_NOTES) this.held.push({ note, velocity })
    this.applyUnisonDetune(midiNoteToFreq(note))
  }

  noteOff(note: number): void {
    this.removeNote(note)
    if (this.held.length > 0) {
      this.applyUnisonDetune(midiNoteToFreq(this.held[this.held.length - 1].note))
    } else {
      for (const v of this.voices) v.noteOff()
    }
  }

  /** The XY pad's pitch: sets the target only, slewed by the pad's minimum glide. */
  setPitchHz(hzIn: number): void {
    const hz = f(hzIn)
    this.lastBaseHz = hz
    if (!this.voices[0].isActive()) this.applyUnisonDetune(hz)
    const n = this.unisonCount
    for (let i = 0; i < n; i++) {
      this.voices[i].minGlide = XY_PAD_GLIDE
      this.voices[i].setPitchTarget(detunedHz(hz, this.unisonDetune, i, n))
    }
  }

  /** Slide back to the top of the note stack without retriggering (the pad let go). */
  restoreNoteStack(): void {
    if (this.held.length === 0) return
    const hz = midiNoteToFreq(this.held[this.held.length - 1].note)
    this.lastBaseHz = hz
    const n = this.unisonCount
    for (let i = 0; i < n; i++) {
      this.voices[i].minGlide = 0
      this.voices[i].setPitchTarget(detunedHz(hz, this.unisonDetune, i, n))
    }
  }

  setVowel(v: number): void {
    for (const voice of this.voices) voice.setVowel(v)
  }
  setVoice(v: number): void {
    this.baseVoice = f(v)
    this.applyVoiceSpread()
  }
  setGlide(v: number): void {
    for (const voice of this.voices) voice.setGlide(v)
  }
  setVibrato(v: number): void {
    for (const voice of this.voices) voice.setVibrato(v)
  }
  setVibratoRate(v: number): void {
    for (const voice of this.voices) voice.setVibratoRate(v)
  }
  setPitchBend(semitones: number): void {
    for (const voice of this.voices) voice.setPitchBend(semitones)
  }
  setAspiration(v: number): void {
    for (const voice of this.voices) voice.setAspiration(v)
  }
  setAttack(seconds: number): void {
    for (const voice of this.voices) voice.setAttack(seconds)
  }
  setDecay(seconds: number): void {
    for (const voice of this.voices) voice.setDecay(seconds)
  }
  setSustain(level: number): void {
    for (const voice of this.voices) voice.setSustain(level)
  }
  setRelease(seconds: number): void {
    for (const voice of this.voices) voice.setRelease(seconds)
  }

  setUnison(countIn: number): void {
    let count = Math.trunc(countIn)
    if (count < 1) count = 1
    if (count > MAX_UNISON) count = MAX_UNISON
    const oldCount = this.unisonCount
    this.unisonCount = count
    this.targetVoiceGain = f(1 / f(Math.sqrt(count)))
    if (oldCount === count) return
    if (!this.voices[0].isActive()) return

    const baseHz = this.lastBaseHz
    // fade the excess voices through the release, so the 3 ms anti-click applies
    for (let i = count; i < oldCount; i++) this.voices[i].envStage = EnvStage.Release
    for (let i = 0; i < count && i < oldCount; i++)
      this.voices[i].setPitchDirect(detunedHz(baseHz, this.unisonDetune, i, count))
    for (let i = oldCount; i < count; i++)
      this.voices[i].noteOn(detunedHz(baseHz, this.unisonDetune, i, count), 1)
    this.applyVoiceSpread()
  }

  setUnisonDetune(cents: number): void {
    this.unisonDetune = f(cents)
    if (this.voices[0].isActive() && this.unisonCount > 1) {
      const n = this.unisonCount
      for (let i = 0; i < n; i++)
        this.voices[i].setPitchDirect(detunedHz(this.lastBaseHz, cents, i, n))
    }
  }

  setUnisonVoiceSpread(spread: number): void {
    this.unisonVoiceSpread = f(spread)
    this.applyVoiceSpread()
  }

  setDelayMix(v: number): void {
    this.delay.setMix(v)
  }
  setDelayRate(v: number): void {
    this.delay.setRate(v)
  }
  setVolume(v: number): void {
    this.ccVolume = clamp01(f(v))
  }
  setLevel(v: number): void {
    this.level = clamp01(f(v))
  }

  /*
   * MonkSynth's own CC table in the engine. The plugin does not call it: its controller maps
   * CCs to parameters instead (see processor.ts), and so does this port. Kept for the tests.
   */
  midiCc(cc: number, value: number): void {
    switch (cc) {
      case 1:
        this.setVibrato(value)
        break
      case 5:
        this.setGlide(value)
        break
      case 7:
        this.ccVolume = f(f(f(value) * 127) * f(0.001))
        break
      case 12:
        this.delay.setMix(value)
        break
      case 13:
        this.setVoice(value)
        break
      default:
        break
    }
  }

  getVowel(): number {
    return this.voices[0].currentVowel
  }

  /** The pitch on the XY pad's scale, C3 0 to C4 1. */
  getPitchNormalized(): number {
    const norm = f(f(this.voices[0].currentPitch - 48) / 12)
    return norm < 0 ? 0 : norm > 1 ? 1 : norm
  }

  isActive(): boolean {
    return this.voices.some((v) => v.isActive())
  }

  amplitude(): number {
    return this.voices[0].amplitude()
  }

  /** Render one chunk of at most MAX_BUF samples. */
  private processChunk(outL: Float32Array, outR: Float32Array, offset: number, n: number): void {
    const mono = this.scratchMono
    mono.fill(0, 0, n)
    // every voice in the unison, and any beyond it still releasing
    for (let v = 0; v < MAX_UNISON; v++) {
      const voice = this.voices[v]
      if (v >= this.unisonCount && !voice.isActive()) continue
      this.scratchVoice.fill(0, 0, n)
      voice.process(this.scratchVoice, n)
      for (let i = 0; i < n; i++) mono[i] += this.scratchVoice[i]
    }

    const k = this.gainCoeff
    for (let i = 0; i < n; i++) {
      this.currentVoiceGain = f(
        this.currentVoiceGain + f(k * f(this.targetVoiceGain - this.currentVoiceGain))
      )
      mono[i] *= this.currentVoiceGain
    }

    this.delay.process(mono, this.scratchL, this.scratchR, n)

    // pitch compensation x CC7 x level, smoothed per sample like the voice gain
    const target = f(f(this.voices[0].amplitude() * this.ccVolume) * this.level)
    if (this.currentOutGain < 0) this.currentOutGain = target
    for (let i = 0; i < n; i++) {
      this.currentOutGain = f(this.currentOutGain + f(k * f(target - this.currentOutGain)))
      outL[offset + i] = this.scratchL[i] * this.currentOutGain
      outR[offset + i] = this.scratchR[i] * this.currentOutGain
    }
  }

  /** Render n samples into outL and outR from offset; any length, in chunks. */
  process(outL: Float32Array, outR: Float32Array, n: number, offset = 0): void {
    let done = 0
    while (done < n) {
      const len = Math.min(n - done, MAX_BUF)
      this.processChunk(outL, outR, offset + done, len)
      done += len
    }
  }
}
