/*
 * The monk's frame logic, after MonkSynth's cpp/src/monk_view.cpp (MIT, Copyright (c) 2026
 * Jonathan Taylor; see ../LICENSE). The sprite sheet is 5 columns x 6 rows of frames, a column
 * every 314 px and a frame 311 px square. Column 0 (frames 0-5) is the idle animation; while a
 * note sounds the vowel picks one of frames 6-29.
 */

export const FRAME_SIZE = 311
export const COLUMN_WIDTH = 314
export const ROWS_PER_COLUMN = 6
export const NUM_COLUMNS = 5
export const TOTAL_FRAMES = NUM_COLUMNS * ROWS_PER_COLUMN

export const TICK_MS = 100
const HOLD_TICKS = 48
export const HOLD_FRAME = 5
export const BLINK_FRAME = 2
const BLINKS: readonly (readonly [number, number])[] = [
  [14, 17],
  [31, 34],
]
const SHUFFLE_SEQ = [
  5, 3, 4, 3, 2, 1, 0, 1, 5, 3, 4, 3, 5, 1, 0, 1, 2, 3, 4, 3, 5, 1, 0, 1,
] as const
const SHUFFLE_TICKS_PER_STEP = 2

export type IdleState = {
  phase: "hold" | "shuffle"
  ticks: number
  seqPos: number
  frame: number
}

/** The state when a note has just ended: hold on frame 5. */
export const initialIdle = (): IdleState => ({
  phase: "hold",
  ticks: 0,
  seqPos: 0,
  frame: HOLD_FRAME,
})

/** One 100 ms tick of the idle animation: a held pose with two blinks, then a shuffle of mouth shapes. */
export function idleTick(s: IdleState): IdleState {
  const ticks = s.ticks + 1
  if (s.phase === "hold") {
    if (ticks >= HOLD_TICKS) return { phase: "shuffle", ticks: 0, seqPos: 0, frame: SHUFFLE_SEQ[0] }
    const blinking = BLINKS.some(([from, to]) => ticks >= from && ticks < to)
    return { ...s, ticks, frame: blinking ? BLINK_FRAME : HOLD_FRAME }
  }
  if (ticks % SHUFFLE_TICKS_PER_STEP === 0) {
    const seqPos = (s.seqPos + 1) % SHUFFLE_SEQ.length
    return { ...s, ticks, seqPos, frame: SHUFFLE_SEQ[seqPos] }
  }
  return { ...s, ticks }
}

/** While a note sounds the vowel maps across frames 6-29. */
export function vowelFrame(vowel: number): number {
  const v = Math.min(1, Math.max(0, vowel))
  return 6 + Math.trunc(v * 23 + 0.5)
}

/** Where a frame sits on the sheet, in source pixels. */
export function framePosition(frameIn: number): { column: number; row: number } {
  const frame = Math.min(TOTAL_FRAMES - 1, Math.max(0, frameIn))
  return { column: Math.trunc(frame / ROWS_PER_COLUMN), row: frame % ROWS_PER_COLUMN }
}
