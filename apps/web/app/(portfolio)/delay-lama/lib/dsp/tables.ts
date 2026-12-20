/*
 * Port of MonkSynth (https://github.com/JonET/monksynth, MIT, Copyright (c) 2026 Jonathan Taylor):
 * the table builders and pitch maths of dsp/voice.c. See ../../LICENSE.
 */

export const PI = Math.PI
export const TAU = Math.PI * 2

export const NUM_FORMANTS = 3
export const SPLINE_SEG_SIZE = 320 // samples per cubic spline segment (4 segments)
export const SPLINE_TBL_SIZE = 1280
export const SINE_TBL_SIZE = 1024
export const MAX_GRAIN = 3840 // 192000 * 0.02: the grain is clamped to this above 192 kHz
export const PITCH_TABLE_BASE = 8.175799 // frequency of MIDI note 0 (C-1)
export const GRAIN_DURATION = 0.02
export const ASPIRATION_PERIOD1 = 0.000202 // ~4951 Hz breath component
export const ASPIRATION_PERIOD2 = 0.000263 // ~3802 Hz breath component
export const MIN_PITCH_HZ = 8
export const MAX_PITCH_HZ = 20000

/** Formant centre frequencies (Hz) at the five vowel positions [a, e, i, o, u]. */
export const FORMANT_FREQS: readonly (readonly number[])[] = [
  [280, 450, 800, 350, 270], // F1
  [600, 800, 1150, 2000, 2140], // F2
  [2240, 2830, 2900, 2800, 2950], // F3
]

/** Formant bandwidths: the exponential decay rate of each formant. */
export const FORMANT_BW: readonly number[] = [32.5, 47.5, 62.5]

/** NaN-safe: NaN fails both comparisons and maps to lo. */
export function clampf(x: number, lo: number, hi: number): number {
  return x > lo ? (x < hi ? x : hi) : lo
}

/** Sample rates outside this range fall back to 44.1 kHz (NaN fails the comparison). */
export function sanitizeSampleRate(sr: number): number {
  return sr >= 1000 && sr <= 768000 ? sr : 44100
}

export function noteToHz(note: number): number {
  return 440 * 2 ** ((note - 69) / 12)
}

export function hzToNote(hz: number): number {
  return 12 * Math.log2(hz / 440) + 69
}

export type FofTables = {
  sampleRate: number
  grainLen: number
  sine: Float32Array
  formant: Float32Array[]
  cosWindow: Float32Array
  expDecay: Float32Array
  aspiration: Float32Array
}

export function grainLenFor(sampleRate: number): number {
  const len = Math.floor(sampleRate * GRAIN_DURATION)
  return len > MAX_GRAIN ? MAX_GRAIN : len
}

function buildSine(): Float32Array {
  const t = new Float32Array(SINE_TBL_SIZE)
  for (let i = 0; i < SINE_TBL_SIZE; i++) t[i] = Math.sin((TAU * i) / SINE_TBL_SIZE)
  return t
}

/**
 * Catmull-Rom spline through the five vowel control points, endpoints duplicated so the curve
 * passes through all five. Sweeps the formants smoothly as the vowel parameter moves 0 to 1.
 */
export function buildFormantTables(): Float32Array[] {
  return FORMANT_FREQS.map((pts) => {
    const out = new Float32Array(SPLINE_TBL_SIZE)
    const padded = [pts[0], pts[0], pts[1], pts[2], pts[3], pts[4], pts[4]]
    for (let seg = 0; seg < 4; seg++) {
      const p0 = padded[seg]
      const p1 = padded[seg + 1]
      const p2 = padded[seg + 2]
      const p3 = padded[seg + 3]
      for (let i = 0; i < SPLINE_SEG_SIZE; i++) {
        const t = i / SPLINE_SEG_SIZE
        const t2 = t * t
        const t3 = t2 * t
        out[seg * SPLINE_SEG_SIZE + i] =
          0.5 *
          (2 * p1 +
            (-p0 + p2) * t +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
            (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
      }
    }
    return out
  })
}

/**
 * Grain envelope (short cosine attack, flat, cosine release that does not reach zero) and the
 * exponential decay table, 4x the grain length so each formant bandwidth can index into it.
 */
export function buildWindowAndDecay(sampleRate: number, grainLen: number) {
  const cosWindow = new Float32Array(MAX_GRAIN)
  const expDecay = new Float32Array(MAX_GRAIN * 4)
  const attackLen = Math.floor(sampleRate * 0.0018)
  const releaseStart = Math.floor(sampleRate * 0.013)
  const releaseLen = Math.floor(sampleRate * 0.007)

  for (let i = 0; i < grainLen; i++) cosWindow[i] = 1
  for (let i = 0; i < attackLen && i < grainLen; i++)
    cosWindow[i] = 0.5 * (1 - Math.cos((PI * i) / attackLen))
  for (let i = releaseStart; i < grainLen; i++)
    cosWindow[i] = 0.5 * (1 - Math.cos((PI * (releaseLen + i)) / releaseLen))

  const bw = 50 * PI
  for (let i = 0; i < grainLen * 4; i++) expDecay[i] = Math.exp((-bw * i) / sampleRate)
  return { cosWindow, expDecay }
}

/** Breath noise: two inharmonic decaying sinusoids (~4951 Hz and ~3802 Hz). */
export function buildAspiration(
  sampleRate: number,
  grainLen: number,
  expDecay: Float32Array
): Float32Array {
  const out = new Float32Array(MAX_GRAIN)
  const p1 = sampleRate * ASPIRATION_PERIOD1
  const p2 = sampleRate * ASPIRATION_PERIOD2
  const decayLen = grainLen * 4
  for (let i = 0; i < grainLen; i++) {
    const s1 = Math.sin((TAU * i) / p1)
    const d1i = Math.floor(i * 3)
    const d1 = d1i < decayLen ? expDecay[d1i] : 0
    const s2 = Math.sin((TAU * i) / p2)
    const d2i = Math.floor(i * 3.5)
    const d2 = d2i < decayLen ? expDecay[d2i] : 0
    out[i] = s1 * d1 + s2 * d2
  }
  return out
}

const cache = new Map<number, FofTables>()
let sharedFormant: Float32Array[] | null = null
let sharedSine: Float32Array | null = null

/** The tables for one sample rate, built once and shared by every voice. */
export function getTables(sampleRateIn: number): FofTables {
  const sampleRate = sanitizeSampleRate(sampleRateIn)
  const hit = cache.get(sampleRate)
  if (hit) return hit
  sharedSine ??= buildSine()
  sharedFormant ??= buildFormantTables()
  const grainLen = grainLenFor(sampleRate)
  const { cosWindow, expDecay } = buildWindowAndDecay(sampleRate, grainLen)
  const aspiration = buildAspiration(sampleRate, grainLen, expDecay)
  const tables: FofTables = {
    sampleRate,
    grainLen,
    sine: sharedSine,
    formant: sharedFormant,
    cosWindow,
    expDecay,
    aspiration,
  }
  cache.set(sampleRate, tables)
  return tables
}

/** Linear interpolation into the formant spline table. */
export function lookupFormant(formant: Float32Array, vowel: number): number {
  const pos = clampf(vowel, 0, 1) * (SPLINE_TBL_SIZE - 1)
  let idx = Math.trunc(pos)
  if (idx < 0) idx = 0
  if (idx > SPLINE_TBL_SIZE - 2) idx = SPLINE_TBL_SIZE - 2
  const frac = pos - idx
  return formant[idx] * (1 - frac) + formant[idx + 1] * frac
}

/**
 * Pitch to grain period in samples, quantised to 32 steps per semitone. The stepping is audible
 * and intentional: it gives the voice its characteristic pitch quality.
 */
export function grainPeriod(sampleRate: number, midiNote: number): number {
  const internal = clampf(midiNote, 0, 150) - 12
  const tableIdx = Math.trunc(internal * 32)
  const freq = 2 ** (tableIdx / 384) * PITCH_TABLE_BASE
  const period = sampleRate / freq
  return period >= 1 ? period : 1
}

/** Pitch-dependent loudness compensation: louder at low pitches, quieter at high ones. */
export function pitchAmplitude(currentPitch: number): number {
  const internal = currentPitch - 12
  return clampf(internal * (-1 / 72) + 2, 0.1, 3)
}
