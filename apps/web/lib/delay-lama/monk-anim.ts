/*
 * The monk's face, as MonkSynth's cpp/src/monk_view.cpp draws it (MIT, Jonathan Taylor): while a
 * note sounds the vowel picks one of frames 6 to 29; while idle a 100 ms timer holds frame 5 with
 * two blinks, then shuffles through column 0, and a note's end starts the hold again.
 */

export const MONK_TICK_MS = 100
export const MONK_FRAME = 311
export const MONK_COLUMN_WIDTH = 314
export const MONK_ROWS_PER_COLUMN = 6
export const MONK_TOTAL_FRAMES = 30

const HOLD_FRAME = 5
const BLINK_FRAME = 2
const HOLD_TICKS = 48
const BLINK1 = [14, 17] as const
const BLINK2 = [31, 34] as const
const SHUFFLE_TICKS_PER_STEP = 2
const SHUFFLE_SEQ = [5, 3, 4, 3, 2, 1, 0, 1, 5, 3, 4, 3, 5, 1, 0, 1, 2, 3, 4, 3, 5, 1, 0, 1]

export type MonkIdle = {
  phase: "hold" | "shuffle"
  ticks: number
  seqPos: number
  frame: number
}

export const MONK_IDLE_START: MonkIdle = { phase: "hold", ticks: 0, seqPos: 0, frame: HOLD_FRAME }

/** MonkView::onIdleTick */
export function monkIdleTick(s: MonkIdle): MonkIdle {
  const ticks = s.ticks + 1
  if (s.phase === "hold") {
    const blink =
      (ticks >= BLINK1[0] && ticks < BLINK1[1]) || (ticks >= BLINK2[0] && ticks < BLINK2[1])
    if (ticks >= HOLD_TICKS) return { phase: "shuffle", ticks: 0, seqPos: 0, frame: SHUFFLE_SEQ[0] }
    return { ...s, ticks, frame: blink ? BLINK_FRAME : HOLD_FRAME }
  }
  if (ticks % SHUFFLE_TICKS_PER_STEP === 0) {
    const seqPos = (s.seqPos + 1) % SHUFFLE_SEQ.length
    return { ...s, ticks, seqPos, frame: SHUFFLE_SEQ[seqPos] }
  }
  return { ...s, ticks }
}

/** MonkView::draw's frame while a note sounds: the vowel across columns 1 to 4. */
export function monkVowelFrame(vowel: number): number {
  const v = Math.min(1, Math.max(0, vowel))
  return 6 + Math.trunc(Math.fround(Math.fround(v * 23) + 0.5))
}

/** Where a frame lies in monk-strip.png: 5 columns of 6, 314 px apart, each 311 square. */
export function monkFrameOffset(frame: number): { x: number; y: number } {
  const i = Math.min(MONK_TOTAL_FRAMES - 1, Math.max(0, Math.trunc(frame)))
  return {
    x: Math.trunc(i / MONK_ROWS_PER_COLUMN) * MONK_COLUMN_WIDTH,
    y: (i % MONK_ROWS_PER_COLUMN) * MONK_FRAME,
  }
}
