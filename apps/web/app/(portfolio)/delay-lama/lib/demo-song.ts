import { P } from "@/lib/delay-lama/params"
import type { ReverbSettings } from "@/lib/delay-lama/reverb"
import { type BassNote, type Song, type SongNote, sameSong } from "@/lib/delay-lama/song"

/*
 * The demo the roll opens with: the lead hook of Freaks (Timmy Trumpet and Savage, 2014), the
 * hit that was sung by this monk. E minor at 128 BPM, transcribed from a letter-note tab of the
 * lead (pianoletternotes.blogspot.com) and set an octave up to E3-E4, the range Hooktheory gives
 * for the melody. It is two 2-bar phrases, a call and its answer; the record repeats them.
 *
 * Its note lengths are measured from the record (the official upload's intro, 7.7 to 22.7 s,
 * where the monk sings the hook four times on his own): each phrase's first E is held about
 * 270 ms, the last note about 550 ms on the call's B and 500 ms on the answer's E, and every
 * other note sounds about 65 ms of its 117 ms 16th before a hard cut. The song's gate sets the
 * short ones and each held note has its own; the 15 ms release of the demo's sound gives the
 * cut.
 *
 * Under the cuts the record lets a room ring, and the demo's reverb is set to match it: 10 ms
 * after a held note's cut the record's tail is about 10 dB under the note, 20 dB by 100 ms, then
 * falls some 23 dB a second; after the short notes it is 12 dB down at 10 ms and 23 dB by 100.
 * The tail is wide (its sides barely correlate) and a little darker than the voice. Rendered
 * and measured the same way, the demo's settings come within about 1.5 dB of those points.
 *
 * Under him, as in the record's drop, a four-on-the-floor kick and a bass on low E (E1) that
 * falls through D sharp to D on each phrase's last two 16ths. The record's bass pumps under
 * every kick, about 22 dB down at the bottom, and so does the demo's.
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

/* the gates of the held notes, so each sounds as long as on the record at 128 BPM */
const HELD_FIRST = 0.75
const HELD_CALL_END = 0.92
const HELD_ANSWER_END = 0.84

/** The run every phrase opens with: a held low E, a B pushed off the beat, five quavers of E. */
function opening(at: number): SongNote[] {
  return [
    { step: at, length: 3, note: E3, vowel: O, gate: HELD_FIRST },
    { step: at + 3, length: 1, note: B3, vowel: O },
    ...[4, 6, 8, 10, 12].map((s) => ({ step: at + s, length: 1, note: E4, vowel: A })),
  ]
}

const E1 = 28
const DS1 = 27
const D1 = 26

/** The reverb fitted to the record's tail (see above). */
export const DEMO_REVERB: ReverbSettings = { amount: 0.45, decay: 3.5, tone: 1 }

/** The bass's pump: 1 - 0.92 leaves 0.08 of it at the bottom, 22 dB down, as on the record. */
export const DEMO_PUMP = 0.92

/** A phrase of the bass: low E, then the fall on its last two 16ths. */
function bassPhrase(at: number): BassNote[] {
  return [
    { step: at, length: 30, note: E1 },
    { step: at + 30, length: 1, note: DS1 },
    { step: at + 31, length: 1, note: D1 },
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
    { step: 24, length: 5, note: B3, vowel: A, gate: HELD_CALL_END },
    // the answer: down through G and F sharp to the low E
    ...opening(32),
    { step: 46, length: 1, note: B3, vowel: A },
    { step: 48, length: 1, note: C4, vowel: E },
    { step: 50, length: 1, note: B3, vowel: A },
    { step: 52, length: 1, note: G3, vowel: O },
    { step: 54, length: 1, note: FS3, vowel: O },
    { step: 56, length: 5, note: E3, vowel: O, gate: HELD_ANSWER_END },
  ],
  kick: { steps: Array.from({ length: 16 }, (_, i) => i * 4), level: 0.8 },
  bass: { notes: [...bassPhrase(0), ...bassPhrase(32)], level: 0.7, pump: DEMO_PUMP },
  reverb: DEMO_REVERB,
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

/** Whether a song is still the demo, so the roll can say what it is. Its reverb is its sound,
 * as the delay and release are, so a song with another reverb or none is still the demo. */
export function isDemo(song: Song): boolean {
  return sameSong({ ...song, reverb: undefined }, { ...DEMO_SONG, reverb: undefined })
}
