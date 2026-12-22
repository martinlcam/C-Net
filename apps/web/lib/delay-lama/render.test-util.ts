import { LamaChain } from "./chain"
import type { ReverbSettings } from "./reverb"
import { backingEvents, type Song, songEvents, songFrames } from "./song"

/*
 * Render a song as the WAV export does: the parameters and every event, the monk's and the
 * backing's, set up front, then the worklet's chain in 128-frame blocks, with the export's 4 s
 * tail. The reverb is the song's own unless one is given, as the page plays a loaded song.
 */
export function renderExport(
  song: Song,
  params: readonly number[],
  sampleRate = 48000,
  reverb: ReverbSettings | undefined = song.reverb,
  passes = 1
) {
  const chain = new LamaChain(sampleRate, params, reverb)
  const pass = songFrames(song, sampleRate)
  for (let p = 0; p < passes; p++)
    chain.schedule(
      songEvents(song, sampleRate, p * pass),
      backingEvents(song, sampleRate, p * pass)
    )
  const frames = passes * pass + 4 * sampleRate
  const l = new Float32Array(frames)
  const r = new Float32Array(frames)
  for (let i = 0; i < frames; i += 128) {
    const n = Math.min(128, frames - i)
    chain.process(l.subarray(i, i + n), r.subarray(i, i + n), n, i)
  }
  /** the loudest sample from frame a to frame b, in dBFS */
  const dbfs = (a: number, b: number) => {
    let m = 0
    for (let i = Math.max(0, Math.floor(a)); i < Math.min(frames, b); i++)
      m = Math.max(m, Math.abs(l[i]), Math.abs(r[i]))
    return m > 0 ? 20 * Math.log10(m) : -Infinity
  }
  return { l, r, frames, dbfs }
}

/*
 * How long a note sounds from its onset, in ms, measured as the record was: the level over a
 * 10 ms window, the note's body taken as its median 15 to 50 ms in, and the note over once the
 * level falls `drop` dB under that, at least 30 ms in.
 */
export function soundingMs(samples: Float32Array, from: number, sampleRate: number, drop = 10) {
  const w = Math.round(0.01 * sampleRate)
  const level = (i: number) => {
    let s = 0
    for (let k = i - (w >> 1); k < i + (w >> 1); k++) s += (samples[k] ?? 0) ** 2
    return 10 * Math.log10(s / w + 1e-20)
  }
  let on = from
  while (on < samples.length && level(on) < -60) on++
  const body: number[] = []
  for (let i = on + 0.015 * sampleRate; i < on + 0.05 * sampleRate; i += 16)
    body.push(level(Math.round(i)))
  body.sort((a, b) => a - b)
  const floor = body[body.length >> 1] - drop
  for (let i = on + Math.round(0.03 * sampleRate); i < samples.length; i += 8)
    if (level(i) < floor) return ((i - on) / sampleRate) * 1000
  return Infinity
}

/*
 * What a small speaker leaves of a signal: a 4th-order Butterworth high-pass at fc, as two
 * biquads. A laptop's speakers roll off under about 200 Hz and a phone's under 350 to 400.
 */
export function highpass(x: ArrayLike<number>, fc: number, sampleRate: number): Float64Array {
  return butterworth(x, fc, sampleRate, true)
}

/** The other side: what is under fc, by a 4th-order Butterworth low-pass. */
export function lowpass(x: ArrayLike<number>, fc: number, sampleRate: number): Float64Array {
  return butterworth(x, fc, sampleRate, false)
}

/** What lies between lo and hi: the high-pass, then the low-pass. */
export function bandpass(x: ArrayLike<number>, lo: number, hi: number, sampleRate: number) {
  return lowpass(highpass(x, lo, sampleRate), hi, sampleRate)
}

/*
 * The bands a kick is heard in on a small speaker (its knock, its click's body, its click's top),
 * and the window its energy is taken over. A hit is heard by its energy over some tens of ms
 * against what else sounds in the same band at the same time, not by its loudest instant.
 */
export const KICK_BANDS: ReadonlyArray<readonly [lo: number, hi: number]> = [
  [200, 500],
  [500, 2000],
  [2000, 6000],
]
export const KICK_WINDOW = 0.06

function butterworth(x: ArrayLike<number>, fc: number, sampleRate: number, high: boolean) {
  let y = Float64Array.from(x)
  const w = (2 * Math.PI * fc) / sampleRate
  const c = Math.cos(w)
  for (const q of [0.5411961, 1.306563]) {
    const alpha = Math.sin(w) / (2 * q)
    const b1 = (high ? -(1 + c) : 1 - c) / (1 + alpha)
    const b0 = Math.abs(b1) / 2
    const a1 = (-2 * c) / (1 + alpha)
    const a2 = (1 - alpha) / (1 + alpha)
    const out = new Float64Array(y.length)
    let x1 = 0
    let x2 = 0
    let y1 = 0
    let y2 = 0
    for (let i = 0; i < y.length; i++) {
      const v = b0 * (y[i] + x2) + b1 * x1 - a1 * y1 - a2 * y2
      x2 = x1
      x1 = y[i]
      y2 = y1
      y1 = v
      out[i] = v
    }
    y = out
  }
  return y
}

/** The mean level from frame a to frame b, in dBFS. */
export function rmsDb(x: ArrayLike<number>, a: number, b: number): number {
  const from = Math.max(0, Math.round(a))
  const to = Math.min(x.length, Math.round(b))
  let s = 0
  for (let i = from; i < to; i++) s += x[i] * x[i]
  return 10 * Math.log10(s / (to - from) + 1e-20)
}

/** The loudest 10 ms from frame a to frame b, in dBFS: how loud a hit is at its peak. */
export function loudestDb(x: ArrayLike<number>, a: number, b: number, sampleRate: number): number {
  const w = Math.round(0.01 * sampleRate)
  const hop = Math.max(1, Math.round(0.0025 * sampleRate))
  let best = -Infinity
  for (let i = Math.round(a); i + w <= Math.round(b); i += hop)
    best = Math.max(best, rmsDb(x, i, i + w))
  return best
}
