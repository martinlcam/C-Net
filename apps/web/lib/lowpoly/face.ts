// Painting a face on a pet: the box finds the eyes and nose (see find-face.ts). This file
// checks those points against the photo and lays one of @jeanxcrj's sample faces over them.
// Everything here is plain maths on arrays, so it is tested without a browser.

import type { Point } from "./core"
import type { FacePoints, FaceStyle, Stroke } from "./saved"

export type { FacePoints, FaceStyle } from "./saved"

/**
 * One stroke of a face style, in face units: a point (a, b) sits at L + a·(R−L) + b·(N−M),
 * where L and R are the eyes, N the nose and M the middle of the eyes. Size and softness are
 * shares of the gap between the eyes.
 */
export type KitStroke = { pts: Point[]; size: number; soft: number; color: string }

export type FaceKit = {
  style: FaceStyle
  label: string
  strokes: KitStroke[]
  /**
   * Which sample the style came from, the square around its face in sample pixels, and that
   * square cut from her finished sample as a small PNG, for the style's button.
   */
  thumb: { sample: string; box: [number, number, number, number]; picture: string }
}

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
const len = (a: Point) => Math.hypot(a[0], a[1])

/** Brightness of one pixel, 0..255. */
const lum = (photo: Uint8ClampedArray, i: number) =>
  0.299 * photo[i * 4] + 0.587 * photo[i * 4 + 1] + 0.114 * photo[i * 4 + 2]

/**
 * Put the eyes in the kit's order: the nose on the side where her samples have it. Which eye
 * the model calls "left" then doesn't matter, and a mirrored pet gets the same face.
 */
export function orderEyes(p: FacePoints): FacePoints {
  const d = sub(p.rightEye, p.leftEye)
  const n = sub(p.nose, mid(p.leftEye, p.rightEye))
  return d[0] * n[1] - d[1] * n[0] < 0 ? { ...p, leftEye: p.rightEye, rightEye: p.leftEye } : p
}

/**
 * Move a point onto the clearly darkest spot near it (an eye or a nose), searching a quarter of
 * the eye gap around it. Without a spot that stands out, the point stays where it was.
 */
export function snapToDark(
  photo: Uint8ClampedArray,
  alpha: Uint8Array,
  w: number,
  h: number,
  p: Point,
  gap: number
): Point {
  const r = Math.max(2, Math.round(gap * 0.25))
  const cx = Math.round(p[0])
  const cy = Math.round(p[1])
  const seen: { x: number; y: number; v: number }[] = []
  for (let y = Math.max(1, cy - r); y <= Math.min(h - 2, cy + r); y++) {
    for (let x = Math.max(1, cx - r); x <= Math.min(w - 2, cx + r); x++) {
      if (alpha[y * w + x] < 128) continue
      // a 3×3 average, so one dark speck of fur doesn't count as an eye
      let sum = 0
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) sum += lum(photo, (y + dy) * w + x + dx)
      seen.push({ x, y, v: sum / 9 })
    }
  }
  if (seen.length === 0) return p
  const values = seen.map((s) => s.v).sort((a, b) => a - b)
  const darkest = values[0]
  const median = values[Math.floor(values.length / 2)]
  if (median - darkest < 35) return p
  let sx = 0
  let sy = 0
  let n = 0
  for (const s of seen) {
    if (s.v > darkest + 10) continue
    sx += s.x
    sy += s.y
    n++
  }
  return [sx / n, sy / n]
}

/**
 * Whether the points make a believable face on this pet. Returns why not, or null when they do.
 * A wrong face is worse than none, so anything odd is refused.
 */
export function checkFace(
  p: FacePoints,
  alpha: Uint8Array,
  w: number,
  h: number,
  /** The width of the face box the model found, if known. */
  faceWidth?: number
): string | null {
  const size = Math.max(w, h)
  const d = sub(p.rightEye, p.leftEye)
  const gap = len(d)
  if (gap < size * 0.04) return "the eyes are too close together"
  // The model always places both eyes, guessing one that's hidden. Front-on, the eyes are about
  // a third of the face's width apart; under a fifth (0.28% of labelled faces) means side-on.
  if (faceWidth && gap < faceWidth * 0.2) return "the face is turned side-on"
  if (gap > size * 0.6) return "the eyes are too far apart"
  for (const pt of [p.leftEye, p.rightEye, p.nose]) {
    const x = Math.round(pt[0])
    const y = Math.round(pt[1])
    if (x < 0 || y < 0 || x >= w || y >= h || alpha[y * w + x] < 128) {
      return "a point is off the pet"
    }
  }
  const u: Point = [d[0] / gap, d[1] / gap]
  const n = sub(p.nose, mid(p.leftEye, p.rightEye))
  const along = (n[0] * u[0] + n[1] * u[1]) / gap
  const across = Math.abs(n[0] * -u[1] + n[1] * u[0]) / gap
  if (across < 0.3 || across > 1.5) return "the nose isn't where a nose goes"
  if (Math.abs(along) > 0.6) return "the nose isn't between the eyes"
  return null
}

/** Lay a face style over the found points: stretched, turned and moved to fit. */
export function placeKit(kit: FaceKit, p: FacePoints): Stroke[] {
  const e1 = sub(p.rightEye, p.leftEye)
  const e2 = sub(p.nose, mid(p.leftEye, p.rightEye))
  const gap = len(e1)
  const at = ([a, b]: Point): Point => [
    p.leftEye[0] + a * e1[0] + b * e2[0],
    p.leftEye[1] + a * e1[1] + b * e2[1],
  ]
  return kit.strokes.map((s) => ({
    pts: s.pts.map(at),
    size: s.size * gap,
    soft: s.soft * gap,
    color: s.color,
    erase: false,
    face: kit.style,
  }))
}

/**
 * Her eyes are near-black, so on dark fur they would vanish. There, add her own soft white
 * highlight just under each eye so the face still reads.
 */
export function darkFurHighlights(
  photo: Uint8ClampedArray,
  w: number,
  h: number,
  p: FacePoints,
  style: FaceStyle
): Stroke[] {
  const d = sub(p.rightEye, p.leftEye)
  const gap = len(d)
  // the face's own "down": across the eye line, towards the nose
  let down: Point = [-d[1] / gap, d[0] / gap]
  const n = sub(p.nose, mid(p.leftEye, p.rightEye))
  if (n[0] * down[0] + n[1] * down[1] < 0) down = [-down[0], -down[1]]
  const r = Math.max(1, Math.round(gap * 0.15))
  const out: Stroke[] = []
  for (const eye of [p.leftEye, p.rightEye]) {
    let sum = 0
    let count = 0
    for (
      let y = Math.max(0, Math.round(eye[1]) - r);
      y <= Math.min(h - 1, Math.round(eye[1]) + r);
      y++
    )
      for (
        let x = Math.max(0, Math.round(eye[0]) - r);
        x <= Math.min(w - 1, Math.round(eye[0]) + r);
        x++
      ) {
        sum += lum(photo, y * w + x)
        count++
      }
    if (count === 0 || sum / count >= 60) continue
    out.push({
      pts: [[eye[0] + down[0] * gap * 0.22, eye[1] + down[1] * gap * 0.22]],
      size: gap * 0.2,
      soft: gap * 0.08,
      color: "rgba(255,255,255,0.4)",
      erase: false,
      face: style,
    })
  }
  return out
}

/** The person's own paint, with any earlier face swapped for this one. */
export function withFace(strokes: Stroke[], face: Stroke[]): Stroke[] {
  return [...strokes.filter((s) => !s.face), ...face]
}

/**
 * The pet's eyes and nose: the ones found before, or found now. Only a found face is kept, so a
 * pet with none (maybe its cut-out was off at first) gets another look on the next pick.
 */
export async function faceOf(
  pet: { face?: FacePoints | null },
  find: () => Promise<FacePoints | null>
): Promise<FacePoints | null> {
  if (pet.face) return pet.face
  const found = await find()
  if (found) pet.face = found
  return found
}

/**
 * The face to paint: the points nudged onto dark spots if they pass the checks, or else the
 * model's own points if those pass. A nudge onto a shadow can break a good face; it should
 * only ever help. Null when neither passes.
 */
export function pickFace(
  model: FacePoints,
  nudged: FacePoints,
  alpha: Uint8Array,
  w: number,
  h: number,
  faceWidth?: number
): FacePoints | null {
  for (const p of [nudged, model]) if (!checkFace(p, alpha, w, h, faceWidth)) return p
  return null
}
