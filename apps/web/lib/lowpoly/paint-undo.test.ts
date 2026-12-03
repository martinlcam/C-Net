import { describe, expect, it } from "bun:test"
import { replaceStrokes, undoStroke } from "./paint-undo"
import type { Stroke } from "./saved"

const stroke = (face?: "fluffy" | "pom"): Stroke => ({
  pts: [[1, 1]],
  size: 3,
  soft: 0,
  color: "#000",
  erase: false,
  ...(face ? { face } : {}),
})
const pet = (strokes: Stroke[]) => ({
  strokes,
  paintUndo: [] as { before: Stroke[]; after: number }[],
})

describe("paint undo", () => {
  it("takes a face change back in one undo", () => {
    const p = pet([stroke()])
    const before = p.strokes
    replaceStrokes(p, [stroke(), stroke("pom"), stroke("pom")])
    expect(undoStroke(p)).toBe(true)
    expect(p.strokes).toBe(before)
  })

  it("after Clear, undo removes hand strokes one at a time, then brings the face back", () => {
    const face = [stroke("fluffy"), stroke("fluffy"), stroke("fluffy")]
    const p = pet(face)
    replaceStrokes(p, [])
    // three hand strokes: as many as the face had, which used to fool undo
    p.strokes = [stroke(), stroke(), stroke()]
    undoStroke(p)
    expect(p.strokes.length).toBe(2)
    undoStroke(p)
    undoStroke(p)
    expect(p.strokes.length).toBe(0)
    undoStroke(p)
    expect(p.strokes).toBe(face)
  })

  it("adds no undo step when nothing changes", () => {
    const p = pet([stroke("pom")])
    expect(replaceStrokes(p, [...p.strokes])).toBe(false)
    expect(p.paintUndo.length).toBe(0)
  })

  it("has nothing to undo on an empty pet", () => {
    expect(undoStroke(pet([]))).toBe(false)
  })
})
