/*
 * The piano roll's song: notes on a 16th-note grid over 1 to 4 bars of 4/4, each with its own
 * vowel, and how it becomes the worklet's timeline. This is the page's own code, not MonkSynth's.
 */

import type { BackingEvent } from "./backing"
import { NUM_PARAMS, P } from "./params"
import type { TimelineEvent } from "./processor"
import { normalizeReverb, type ReverbSettings } from "./reverb"

export const STEPS_PER_BAR = 16
export const MIN_BARS = 1
export const MAX_BARS = 4
export const MIN_BPM = 40
export const MAX_BPM = 240
/** the roll's lowest and highest notes: C3 to C5, two octaves */
export const LOW_NOTE = 48
export const HIGH_NOTE = 72

export type SongNote = {
  /** the 16th it starts on */
  step: number
  /** in 16ths, at least 1 */
  length: number
  /** MIDI note number */
  note: number
  /** 0 to 1, as the Vowel fader: u, o, a, e, i along the way */
  vowel: number
  /** how much of this note sounds, 0.1 to 1, over the song's gate; left out, the song's */
  gate?: number
}

/** The kick lane: the 16ths it is struck on. */
export type KickLane = {
  steps: number[]
  /** 0 to 1 */
  level: number
  muted?: boolean
}

/** A bass note: one voice, so a note that starts cuts the one before it short. */
export type BassNote = { step: number; length: number; note: number }

export type BassLane = {
  notes: BassNote[]
  /** 0 to 1 */
  level: number
  muted?: boolean
  /** how far the bass ducks on each of the kick lane's steps, 0 (left out: none) to 1 */
  pump?: number
}

export type Song = {
  bpm: number
  bars: number
  notes: SongNote[]
  /*
   * How much of each note sounds, 0.1 to 1: under 1 every note is let go that early, so even
   * notes a step apart play detached. Left out, notes sound their full length.
   */
  gate?: number
  /** the backing under the monk; a song saved before it had none and plays as it did */
  kick?: KickLane
  bass?: BassLane
  /** the reverb the song is played with; left out, the page's own is kept */
  reverb?: ReverbSettings
}

export const MIN_GATE = 0.1
/** the bass lane's rows: C1 to E2 */
export const BASS_LOW = 24
export const BASS_HIGH = 40
export const DEFAULT_KICK_LEVEL = 0.8
export const DEFAULT_BASS_LEVEL = 0.7

/** What localStorage keeps: the song and the synth's parameters. */
export type SavedSession = {
  version: 1
  song: Song
  params: number[]
}

export const SONG_STORAGE_KEY = "delay-lama:session"

/* A short phrase to start from: the monk walks up and down the minor pentatonic. */
export const DEFAULT_SONG: Song = {
  bpm: 96,
  bars: 2,
  notes: [
    { step: 0, length: 4, note: 57, vowel: 0.2 },
    { step: 4, length: 2, note: 60, vowel: 0.5 },
    { step: 6, length: 2, note: 62, vowel: 0.8 },
    { step: 8, length: 6, note: 64, vowel: 1 },
    { step: 16, length: 3, note: 67, vowel: 0.6 },
    { step: 19, length: 3, note: 64, vowel: 0.3 },
    { step: 22, length: 2, note: 62, vowel: 0.5 },
    { step: 24, length: 8, note: 57, vowel: 0.1 },
  ],
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function totalSteps(song: Song): number {
  return song.bars * STEPS_PER_BAR
}

/** Seconds in one 16th at the song's tempo. */
export function stepSeconds(bpm: number): number {
  return 60 / bpm / 4
}

/** Cut and clamp a song so every note lies inside it: what the roll and a loaded file go through. */
export function normalizeSong(song: Song): Song {
  const bars = clamp(Math.round(song.bars), MIN_BARS, MAX_BARS)
  const steps = bars * STEPS_PER_BAR
  const notes = song.notes
    .map((n) => {
      const note: SongNote = {
        step: Math.round(n.step),
        length: Math.max(1, Math.round(n.length)),
        note: Math.round(n.note),
        vowel: clamp(n.vowel, 0, 1),
      }
      if (isFiniteNumber(n.gate)) note.gate = clamp(n.gate, MIN_GATE, 1)
      return note
    })
    .filter((n) => n.step >= 0 && n.step < steps && n.note >= LOW_NOTE && n.note <= HIGH_NOTE)
    .map((n) => ({ ...n, length: Math.min(n.length, steps - n.step) }))
    .sort((a, b) => a.step - b.step || a.note - b.note)
  const out: Song = { bpm: clamp(Math.round(song.bpm), MIN_BPM, MAX_BPM), bars, notes }
  if (isFiniteNumber(song.gate) && song.gate < 1) out.gate = clamp(song.gate, MIN_GATE, 1)
  if (song.kick) out.kick = normalizeKick(song.kick, steps)
  if (song.bass) out.bass = normalizeBass(song.bass, steps)
  if (typeof song.reverb === "object" && song.reverb !== null)
    out.reverb = normalizeReverb(song.reverb)
  return out
}

const isFiniteNumber = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x)

const laneLevel = (level: unknown, fallback: number) =>
  isFiniteNumber(level) ? clamp(level, 0, 1) : fallback

function normalizeKick(kick: KickLane, steps: number): KickLane {
  const at = new Set(
    (Array.isArray(kick.steps) ? kick.steps : [])
      .filter(isFiniteNumber)
      .map(Math.round)
      .filter((s) => s >= 0 && s < steps)
  )
  const out: KickLane = {
    steps: [...at].sort((a, b) => a - b),
    level: laneLevel(kick.level, DEFAULT_KICK_LEVEL),
  }
  if (kick.muted === true) out.muted = true
  return out
}

function normalizeBass(bass: BassLane, steps: number): BassLane {
  const notes = (Array.isArray(bass.notes) ? bass.notes : [])
    .filter(
      (n) =>
        typeof n === "object" &&
        n !== null &&
        [n.step, n.length, n.note].every((x) => isFiniteNumber(x))
    )
    .map((n) => ({
      step: Math.round(n.step),
      length: Math.max(1, Math.round(n.length)),
      note: Math.round(n.note),
    }))
    .filter((n) => n.step >= 0 && n.step < steps && n.note >= BASS_LOW && n.note <= BASS_HIGH)
    .sort((a, b) => a.step - b.step || a.note - b.note)
    // one voice: of two notes on a step the higher stays, and each ends where the next begins
    .filter((n, i, all) => all[i + 1]?.step !== n.step)
  for (let i = 0; i < notes.length; i++) {
    const end = notes[i + 1]?.step ?? steps
    notes[i].length = Math.min(notes[i].length, end - notes[i].step)
  }
  const out: BassLane = { notes, level: laneLevel(bass.level, DEFAULT_BASS_LEVEL) }
  if (bass.muted === true) out.muted = true
  if (isFiniteNumber(bass.pump) && bass.pump > 0) out.pump = clamp(bass.pump, 0, 1)
  return out
}

/** Whether two songs are the same once mended: what the roll and storage would make of them. */
export function sameSong(a: Song, b: Song): boolean {
  return JSON.stringify(normalizeSong(a)) === JSON.stringify(normalizeSong(b))
}

export function serializeSession(song: Song, params: readonly number[]): string {
  const session: SavedSession = { version: 1, song: normalizeSong(song), params: [...params] }
  return JSON.stringify(session)
}

/** A stored session, or null when the text is not one. Bad fields are mended, not trusted. */
export function parseSession(text: string | null): SavedSession | null {
  if (!text) return null
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof raw !== "object" || raw === null) return null
  const r = raw as Partial<SavedSession>
  if (r.version !== 1 || typeof r.song !== "object" || r.song === null) return null
  const s = r.song as Partial<Song>
  if (!Array.isArray(s.notes) || typeof s.bpm !== "number" || typeof s.bars !== "number")
    return null
  const notes = s.notes.filter(
    (n): n is SongNote =>
      typeof n === "object" &&
      n !== null &&
      [n.step, n.length, n.note, n.vowel].every((x) => typeof x === "number" && Number.isFinite(x))
  )
  const params = Array.isArray(r.params)
    ? r.params.slice(0, NUM_PARAMS).filter((x): x is number => typeof x === "number")
    : []
  const song: Song = { bpm: s.bpm, bars: s.bars, notes }
  if (typeof s.gate === "number") song.gate = s.gate
  if (typeof s.kick === "object" && s.kick !== null) song.kick = s.kick
  if (typeof s.bass === "object" && s.bass !== null) song.bass = s.bass
  if (typeof s.reverb === "object" && s.reverb !== null) song.reverb = s.reverb
  return { version: 1, song: normalizeSong(song), params }
}

/*
 * One pass of the song as timeline events, from startFrame. Each note sets the vowel at its start
 * (the processor applies parameters before notes at the same frame), then plays. Where one note
 * ends as the next begins, the next note's on goes first, so the monk slides legato as he does
 * with keys held over; the same pitch again is let go first instead, so it sounds anew. A gate
 * under 1, the song's or a note's own, lets that note go early, so it does not run into the next.
 */
export function songEvents(song: Song, sampleRate: number, startFrame = 0): TimelineEvent[] {
  const framesPerStep = stepSeconds(song.bpm) * sampleRate
  const at = (step: number) => startFrame + Math.round(step * framesPerStep)
  const songGate = song.gate !== undefined && song.gate < 1 ? Math.max(MIN_GATE, song.gate) : 1
  type Keyed = { ev: TimelineEvent; order: number }
  const out: Keyed[] = []
  const starts = new Map<number, number[]>()
  for (const n of song.notes) {
    const list = starts.get(n.step) ?? []
    list.push(n.note)
    starts.set(n.step, list)
  }
  for (const n of song.notes) {
    out.push({ ev: { kind: "param", frame: at(n.step), id: P.Vowel, value: n.vowel }, order: 0 })
    out.push({ ev: { kind: "noteOn", frame: at(n.step), note: n.note, velocity: 1 }, order: 2 })
    const end = n.step + n.length
    const gate = n.gate !== undefined ? clamp(n.gate, MIN_GATE, 1) : songGate
    if (gate < 1) {
      out.push({
        ev: { kind: "noteOff", frame: at(n.step + n.length * gate), note: n.note },
        order: 1,
      })
      continue
    }
    const retrigger = starts.get(end)?.includes(n.note) ?? false
    out.push({ ev: { kind: "noteOff", frame: at(end), note: n.note }, order: retrigger ? 1 : 3 })
  }
  out.sort((a, b) => a.ev.frame - b.ev.frame || a.order - b.order)
  return out.map((k) => k.ev)
}

/*
 * One pass of the backing as events, from startFrame: a kick on each of its steps and the bass's
 * notes, none from a muted lane. A bass note that runs into the next is not let go: the next
 * takes the voice over at once. A bass with a pump ducks on each of the kick lane's steps, the
 * kick heard or not, as a sidechain keyed from a muted kick still pumps.
 */
export function backingEvents(song: Song, sampleRate: number, startFrame = 0): BackingEvent[] {
  const framesPerStep = stepSeconds(song.bpm) * sampleRate
  const at = (step: number) => startFrame + Math.round(step * framesPerStep)
  const out: BackingEvent[] = []
  if (song.kick && !song.kick.muted && song.kick.level > 0)
    for (const step of song.kick.steps)
      out.push({ kind: "kick", frame: at(step), level: song.kick.level })
  const bass = song.bass
  if (bass && !bass.muted && bass.level > 0) {
    bass.notes.forEach((n, i) => {
      out.push({ kind: "bassOn", frame: at(n.step), note: n.note, level: bass.level })
      if (bass.notes[i + 1]?.step !== n.step + n.length)
        out.push({ kind: "bassOff", frame: at(n.step + n.length) })
    })
    if (bass.pump && bass.pump > 0 && song.kick)
      for (const step of song.kick.steps)
        out.push({ kind: "pump", frame: at(step), depth: bass.pump })
  }
  const rank = (e: BackingEvent) => (e.kind === "bassOff" ? 0 : 1)
  return out.sort((a, b) => a.frame - b.frame || rank(a) - rank(b))
}

/** The frame count of one pass. */
export function songFrames(song: Song, sampleRate: number): number {
  return Math.round(totalSteps(song) * stepSeconds(song.bpm) * sampleRate)
}

export function noteName(note: number): string {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
  return `${names[note % 12]}${Math.floor(note / 12) - 1}`
}

/*
 * The vowel a value sounds nearest: MonkSynth's five formant points, which its comments name
 * a, e, i, o, u but whose frequencies (280/600 Hz up to 270/2140 Hz) sing u, o, a, e, i.
 */
export function vowelName(v: number): string {
  return ["u", "o", "a", "e", "i"][Math.round(Math.min(1, Math.max(0, v)) * 4)]
}
