/*
 * Port of MonkSynth's dsp/synth.c (MIT, Copyright (c) 2026 Jonathan Taylor). See ../../LICENSE.
 *
 * Top-level synth: unison voices, the stereo delay, the monophonic note stack (last note wins),
 * MIDI CC routing and gain staging. Parameters here are in engine units (the plugin shell in
 * shell.ts maps the normalised 0-1 plugin parameters onto them).
 */
import { MonkDelay } from "./delay"
import { clampf, noteToHz, sanitizeSampleRate } from "./tables"
import { MonkVoice } from "./voice"

export const MAX_BUF = 8192
export const MAX_NOTES = 16
export const MAX_UNISON = 10
const XY_PAD_GLIDE = 0.035

type HeldNote = { note: number; velocity: number }

const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0)

function detunedHz(baseHz: number, detuneCents: number, idx: number, count: number): number {
  if (count <= 1) return baseHz
  const offset = detuneCents * ((idx / (count - 1)) * 2 - 1)
  return baseHz * 2 ** (offset / 1200)
}

/** One-pole coefficient for a ~5 ms gain smoothing time constant. */
function gainSmoothingCoeff(sampleRate: number): number {
  return sampleRate <= 0 ? 1 : 1 - Math.exp(-1 / (0.005 * sampleRate))
}

export class MonkSynthEngine {
  voices: MonkVoice[] = []
  unisonCount = 1
  unisonDetune = 0
  unisonVoiceSpread = 0
  baseVoice = 0
  lastBaseHz = 0
  delay: MonkDelay
  held: HeldNote[] = []
  ccVolume = 0.1
  level = 1
  currentVoiceGain = 1
  targetVoiceGain = 1
  currentOutGain = -1
  gainCoeff: number

  private scratchMono = new Float32Array(MAX_BUF)
  private scratchVoice = new Float32Array(MAX_BUF)
  private scratchL = new Float32Array(MAX_BUF)
  private scratchR = new Float32Array(MAX_BUF)

  constructor(sampleRateIn: number) {
    const sr = sanitizeSampleRate(sampleRateIn)
    this.gainCoeff = gainSmoothingCoeff(sr)
    for (let i = 0; i < MAX_UNISON; i++) {
      const v = new MonkVoice(sr)
      // Stagger vibrato phase and RNG seed so unison voices don't move in lockstep.
      v.vibratoPhase = (1024 * i) / MAX_UNISON
      v.rngState = 12345 + i * 7919
      this.voices.push(v)
    }
    this.delay = new MonkDelay(sr)
    // Rabten preset defaults
    this.setGlide(0.5)
    this.setVowel(0.5)
    this.setVoice(0.5)
    this.delay.setMix(0.8)
  }

  setSampleRate(sampleRateIn: number) {
    const sr = sanitizeSampleRate(sampleRateIn)
    this.gainCoeff = gainSmoothingCoeff(sr)
    for (const v of this.voices) v.setSampleRate(sr)
    const old = this.delay
    this.delay = new MonkDelay(sr)
    this.delay.setMix(old.mix)
    this.delay.setRate(old.rate)
  }

  reset() {
    for (const v of this.voices) v.reset()
    this.delay.reset()
    this.held = []
    this.ccVolume = 0.1
    this.currentVoiceGain = this.targetVoiceGain
    this.currentOutGain = -1
  }

  private removeNote(note: number) {
    this.held = this.held.filter((h) => h.note !== note)
  }

  private applyVoiceSpread() {
    const n = this.unisonCount
    for (let i = 0; i < n; i++) {
      const offset = n > 1 ? this.unisonVoiceSpread * ((i / (n - 1)) * 2 - 1) : 0
      this.voices[i].setVoice(clamp01(this.baseVoice + offset))
    }
  }

  private applyUnisonDetune(baseHz: number) {
    this.lastBaseHz = baseHz
    const n = this.unisonCount
    for (let i = 0; i < n; i++) this.voices[i].noteOn(detunedHz(baseHz, this.unisonDetune, i, n), 1)
  }

  /** Monophonic note stack with last-note priority: releasing the top falls back to the one below. */
  noteOn(note: number, velocity = 1) {
    for (const v of this.voices) v.minGlide = 0 // MIDI uses the portamento knob only
    this.removeNote(note)
    if (this.held.length < MAX_NOTES) this.held.push({ note, velocity })
    this.applyUnisonDetune(noteToHz(note))
  }

  noteOff(note: number) {
    this.removeNote(note)
    const top = this.held[this.held.length - 1]
    if (top) this.applyUnisonDetune(noteToHz(top.note))
    else for (const v of this.voices) v.noteOff()
  }

  /** Direct pitch for the XY pad: only the target moves, minGlide smooths it. */
  setPitchHz(hz: number) {
    this.lastBaseHz = hz
    if (!this.voices[0].isActive()) this.applyUnisonDetune(hz)
    const n = this.unisonCount
    for (let i = 0; i < n; i++) {
      this.voices[i].minGlide = XY_PAD_GLIDE
      this.voices[i].setPitchTarget(detunedHz(hz, this.unisonDetune, i, n))
    }
  }

  /** Slide back to the top held key without retriggering (XY pad released while keys are down). */
  restoreNoteStack() {
    const top = this.held[this.held.length - 1]
    if (!top) return
    const hz = noteToHz(top.note)
    this.lastBaseHz = hz
    const n = this.unisonCount
    for (let i = 0; i < n; i++) {
      this.voices[i].minGlide = 0
      this.voices[i].setPitchTarget(detunedHz(hz, this.unisonDetune, i, n))
    }
  }

  setVowel(v: number) {
    for (const voice of this.voices) voice.setVowel(v)
  }
  setVoice(v: number) {
    this.baseVoice = v
    this.applyVoiceSpread()
  }
  setGlide(v: number) {
    for (const voice of this.voices) voice.setGlide(v)
  }
  setVibrato(v: number) {
    for (const voice of this.voices) voice.setVibrato(v)
  }
  setVibratoRate(v: number) {
    for (const voice of this.voices) voice.setVibratoRate(v)
  }
  setPitchBend(semitones: number) {
    for (const voice of this.voices) voice.setPitchBend(semitones)
  }
  setAspiration(v: number) {
    for (const voice of this.voices) voice.setAspiration(v)
  }
  setAttack(v: number) {
    for (const voice of this.voices) voice.setAttack(v)
  }
  setDecay(v: number) {
    for (const voice of this.voices) voice.setDecay(v)
  }
  setSustain(v: number) {
    for (const voice of this.voices) voice.setSustain(v)
  }
  setRelease(v: number) {
    for (const voice of this.voices) voice.setRelease(v)
  }

  setUnison(countIn: number) {
    const count = Math.min(MAX_UNISON, Math.max(1, Math.trunc(countIn)))
    const old = this.unisonCount
    this.unisonCount = count
    this.targetVoiceGain = 1 / Math.sqrt(count)
    if (old === count) return
    if (!this.voices[0].isActive()) return

    const baseHz = this.lastBaseHz
    // Fade out excess voices through release so the anti-click minimum applies.
    for (let i = count; i < old; i++) this.voices[i].envStage = 4
    for (let i = 0; i < count && i < old; i++)
      this.voices[i].setPitchDirect(detunedHz(baseHz, this.unisonDetune, i, count))
    for (let i = old; i < count; i++)
      this.voices[i].noteOn(detunedHz(baseHz, this.unisonDetune, i, count), 1)
    this.applyVoiceSpread()
  }

  setUnisonDetune(cents: number) {
    this.unisonDetune = cents
    if (this.voices[0].isActive() && this.unisonCount > 1) {
      const n = this.unisonCount
      for (let i = 0; i < n; i++)
        this.voices[i].setPitchDirect(detunedHz(this.lastBaseHz, cents, i, n))
    }
  }

  setUnisonVoiceSpread(spread: number) {
    this.unisonVoiceSpread = spread
    this.applyVoiceSpread()
  }

  setDelayMix(v: number) {
    this.delay.setMix(v)
  }
  setDelayRate(v: number) {
    this.delay.setRate(v)
  }
  setVolume(v: number) {
    this.ccVolume = clamp01(v)
  }
  setLevel(v: number) {
    this.level = clamp01(v)
  }

  /** The synth's own CC mapping (values 0-1). The plugin shell routes CCs through parameters. */
  midiCc(cc: number, value: number) {
    switch (cc) {
      case 1:
        this.setVibrato(value)
        break
      case 5:
        this.setGlide(value)
        break
      case 7:
        this.ccVolume = value * 127 * 0.001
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

  /** Current pitch as 0-1 over the XY pad's range (C3 = 0, C4 = 1). */
  getPitchNormalized(): number {
    return clampf((this.voices[0].currentPitch - 48) / 12, 0, 1)
  }

  isActive(): boolean {
    return this.voices.some((v) => v.isActive())
  }

  amplitude(): number {
    return this.voices[0].amplitude()
  }

  private processChunk(outL: Float32Array, outR: Float32Array, offset: number, n: number) {
    this.scratchMono.fill(0, 0, n)
    for (let v = 0; v < MAX_UNISON; v++) {
      // Voices in the unison set always run (to drain overlap buffers); beyond it only releasing ones.
      if (v >= this.unisonCount && !this.voices[v].isActive()) continue
      this.scratchVoice.fill(0, 0, n)
      this.voices[v].process(this.scratchVoice, n)
      for (let i = 0; i < n; i++) this.scratchMono[i] += this.scratchVoice[i]
    }

    const k = this.gainCoeff
    for (let i = 0; i < n; i++) {
      this.currentVoiceGain += k * (this.targetVoiceGain - this.currentVoiceGain)
      this.scratchMono[i] *= this.currentVoiceGain
    }

    this.delay.process(this.scratchMono, this.scratchL, this.scratchR, n)

    const target = this.amplitude() * this.ccVolume * this.level
    if (this.currentOutGain < 0) this.currentOutGain = target
    for (let i = 0; i < n; i++) {
      this.currentOutGain += k * (target - this.currentOutGain)
      outL[offset + i] = this.scratchL[i] * this.currentOutGain
      outR[offset + i] = this.scratchR[i] * this.currentOutGain
    }
  }

  /** Render `n` samples into outL/outR starting at `offset`. */
  process(outL: Float32Array, outR: Float32Array, n: number, offset = 0) {
    let done = 0
    while (done < n) {
      const chunk = Math.min(MAX_BUF, n - done)
      this.processChunk(outL, outR, offset + done, chunk)
      done += chunk
    }
  }
}
