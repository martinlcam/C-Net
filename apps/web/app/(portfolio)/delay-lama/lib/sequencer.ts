import type { MonkEvent } from "./dsp/shell"
import { BASE_NOTE } from "./keys"

export const STEPS_PER_BAR = 16
export const ROLL_ROWS = 24 // two octaves
export const LOW_NOTE = BASE_NOTE
export const MAX_BARS = 4
export const MIN_TEMPO = 40
export const MAX_TEMPO = 240

export type SeqNote = {
  /** First 16th step. */
  step: number
  /** Length in 16ths. */
  length: number
  /** MIDI note, LOW_NOTE to LOW_NOTE + ROLL_ROWS - 1. */
  pitch: number
  /** 0-1: the vowel the note is sung on. */
  vowel: number
}

export type Pattern = {
  bars: number
  tempo: number
  loop: boolean
  notes: SeqNote[]
}

export const emptyPattern = (): Pattern => ({ bars: 2, tempo: 90, loop: true, notes: [] })

export const totalSteps = (p: Pattern) => p.bars * STEPS_PER_BAR
/** Seconds in one 16th at the pattern's tempo. */
export const stepSeconds = (tempo: number) => 60 / tempo / 4

/**
 * The line is monophonic: a note placed over others shortens the ones before it and replaces
 * the ones that start inside it.
 */
export function placeNote(notes: SeqNote[], note: SeqNote): SeqNote[] {
  const end = note.step + note.length
  const next: SeqNote[] = []
  for (const n of notes) {
    if (n.step >= note.step && n.step < end) continue
    if (n.step < note.step && n.step + n.length > note.step) {
      next.push({ ...n, length: note.step - n.step })
    } else {
      next.push(n)
    }
  }
  next.push(note)
  return next.sort((a, b) => a.step - b.step)
}

/** Keeps notes inside the pattern when it gets shorter. */
export function fitNotes(notes: SeqNote[], steps: number): SeqNote[] {
  return notes
    .filter((n) => n.step < steps)
    .map((n) => (n.step + n.length > steps ? { ...n, length: steps - n.step } : n))
}

/**
 * Events for one pass of the pattern starting at `start` seconds. With `from` set (a time in the
 * pass), notes that ended before it are left out and a note sounding at it starts there.
 * A note's vowel is set just before it; at equal times a note on comes before the previous note
 * off, so touching notes glide into each other (the synth's note stack).
 */
export function passEvents(
  p: Pattern,
  start: number,
  from = start
): { time: number; event: MonkEvent }[] {
  const dur = stepSeconds(p.tempo)
  const out: { time: number; event: MonkEvent; order: number }[] = []
  for (const n of p.notes) {
    const on = start + n.step * dur
    const off = start + (n.step + n.length) * dur
    if (off <= from) continue
    const t = Math.max(on, from)
    out.push({ time: t, order: 0, event: { type: "param", id: "vowel", value: n.vowel } })
    out.push({ time: t, order: 1, event: { type: "noteOn", note: n.pitch } })
    out.push({ time: off, order: 2, event: { type: "noteOff", note: n.pitch } })
  }
  return out
    .sort((a, b) => a.time - b.time || a.order - b.order)
    .map(({ time, event }) => ({ time, event }))
}

/** Where the pattern ends in seconds, and how long a tail the delay and release need. */
export const passSeconds = (p: Pattern) => totalSteps(p) * stepSeconds(p.tempo)

const clampInt = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback

/** Reads a saved pattern, dropping anything that does not fit; null if it is not one. */
export function parsePattern(raw: unknown): Pattern | null {
  if (typeof raw !== "object" || raw === null) return null
  const o = raw as Record<string, unknown>
  const bars = clampInt(o.bars, 1, MAX_BARS, 2)
  const steps = bars * STEPS_PER_BAR
  const notes: SeqNote[] = []
  if (Array.isArray(o.notes)) {
    for (const item of o.notes) {
      if (typeof item !== "object" || item === null) continue
      const n = item as Record<string, unknown>
      const step = clampInt(n.step, 0, steps - 1, -1)
      if (step < 0) continue
      const pitch = clampInt(n.pitch, LOW_NOTE, LOW_NOTE + ROLL_ROWS - 1, LOW_NOTE)
      const length = clampInt(n.length, 1, steps - step, 1)
      const vowel = typeof n.vowel === "number" && Number.isFinite(n.vowel) ? n.vowel : 0.5
      notes.push({ step, length, pitch, vowel: Math.min(1, Math.max(0, vowel)) })
    }
  }
  return {
    bars,
    tempo: clampInt(o.tempo, MIN_TEMPO, MAX_TEMPO, 90),
    loop: o.loop !== false,
    notes: notes.reduce<SeqNote[]>((acc, n) => placeNote(acc, n), []),
  }
}
