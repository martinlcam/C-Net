// Undo for paint. Most changes add one stroke, and undo pops it. Picking a face and Clear swap
// many strokes at once; each of those is kept as one step, so one undo takes it back.

import type { Stroke } from "./saved"

type Painted = { strokes: Stroke[]; paintUndo: { before: Stroke[]; after: number }[] }

/** Swap in a new set of strokes as one undo step. False (and no step) when nothing changes. */
export function replaceStrokes(pet: Painted, next: Stroke[]): boolean {
  const same = next.length === pet.strokes.length && next.every((s, i) => s === pet.strokes[i])
  if (same) return false
  pet.paintUndo.push({ before: pet.strokes, after: next.length })
  pet.strokes = next
  return true
}

/** Undo the last paint step. False when there is nothing to undo. */
export function undoStroke(pet: Painted): boolean {
  // a swap comes back as one step, once the strokes painted after it are undone
  const swap = pet.paintUndo.at(-1)
  if (swap && swap.after === pet.strokes.length) {
    pet.strokes = swap.before
    pet.paintUndo.pop()
    return true
  }
  if (pet.strokes.length === 0) return false
  pet.strokes = pet.strokes.slice(0, -1)
  return true
}
