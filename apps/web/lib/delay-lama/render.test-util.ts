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
