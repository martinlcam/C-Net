import { P } from "@/lib/delay-lama/params"
import type { Song, SongNote } from "@/lib/delay-lama/song"

/*
 * The demo the roll opens with: the lead hook of Freaks (Timmy Trumpet and Savage, 2014), the
 * hit that was sung by this monk. E minor at 128 BPM, transcribed from a letter-note tab of the
 * lead (pianoletternotes.blogspot.com) and set an octave up to E3-E4, the range Hooktheory gives
 * for the melody. It is two 2-bar phrases, a call and its answer; the record repeats them.
 *
 * The hook is played staccato: every note is a single 16th on the roll, and the gate lets it go
 * after half of that (about 60 ms at 128 BPM), so even the B pushed into the run of Es is a hit
 * of its own with silence after it.
 */

const E3 = 52
const FS3 = 54
const G3 = 55
const B3 = 59
const C4 = 60
const E4 = 64

/* sung vowels, as the lane sets them: o for the low pickups and the fall, a for the run of Es,
   e to brighten the turns on C */
const O = 0.25
const A = 0.5
const E = 0.75

/** The run every phrase opens with: a low E, a B pushed off the beat, then five quavers of E. */
function opening(at: number): SongNote[] {
  return [
    { step: at, length: 1, note: E3, vowel: O },
    { step: at + 3, length: 1, note: B3, vowel: O },
    ...[4, 6, 8, 10, 12].map((s) => ({ step: at + s, length: 1, note: E4, vowel: A })),
  ]
}

export const DEMO_SONG: Song = {
  bpm: 128,
  bars: 4,
  gate: 0.5,
  notes: [
    // the call: up to C and back down to B
    ...opening(0),
    { step: 14, length: 1, note: B3, vowel: A },
    { step: 16, length: 1, note: C4, vowel: E },
    { step: 18, length: 1, note: E4, vowel: A },
    { step: 20, length: 1, note: E4, vowel: A },
    { step: 22, length: 1, note: C4, vowel: E },
    { step: 24, length: 1, note: B3, vowel: A },
    // the answer: down through G and F sharp to the low E
    ...opening(32),
    { step: 46, length: 1, note: B3, vowel: A },
    { step: 48, length: 1, note: C4, vowel: E },
    { step: 50, length: 1, note: B3, vowel: A },
    { step: 52, length: 1, note: G3, vowel: O },
    { step: 54, length: 1, note: FS3, vowel: O },
    { step: 56, length: 1, note: E3, vowel: O },
  ],
}

/*
 * The demo's own sound, set when it is loaded or first played: dry, with no delay (Rabten, the
 * default, sends 0.8 of the voice into a feedback delay whose echoes ring on for seconds) and a
 * 15 ms release, so each note stops clean. The presets and the faders are left as they are.
 */
export const DEMO_SOUND: ReadonlyArray<readonly [id: number, value: number]> = [
  [P.Delay, 0],
  [P.Release, 0.003],
]

/** The parameters with the demo's sound over them. */
export function withDemoSound(params: readonly number[]): number[] {
  const next = params.slice()
  for (const [id, value] of DEMO_SOUND) next[id] = value
  return next
}

/** Whether a song is still the demo, so the roll can say what it is. */
export function isDemo(song: Song): boolean {
  if (song.bpm !== DEMO_SONG.bpm || song.bars !== DEMO_SONG.bars) return false
  if (song.gate !== DEMO_SONG.gate) return false
  if (song.notes.length !== DEMO_SONG.notes.length) return false
  return song.notes.every((n, i) => {
    const d = DEMO_SONG.notes[i]
    return n.step === d.step && n.length === d.length && n.note === d.note && n.vowel === d.vowel
  })
}
