// Finding a pet's face: the pet's own working photo goes to the box, where a small model finds
// the eyes and nose. Back here, each point is nudged onto the nearest dark spot and the whole
// face is checked before anything is painted. A wrong face is worse than none.

import { type Progress, sendToBox } from "./box"
import type { Point } from "./core"
import type { Pet } from "./engine"
import { type FacePoints, orderEyes, pickFace, snapToDark } from "./face"

type FaceResult =
  | { found: false }
  | {
      found: true
      score: number
      /** x, y, width, height */
      box: number[]
      leftEye: number[]
      rightEye: number[]
      nose: number[]
    }

/** The pet's working photo as a JPEG, the same pixels its points will land on. */
function photoJpeg(pet: Pet): Promise<Blob> {
  const c = document.createElement("canvas")
  c.width = pet.w
  c.height = pet.h
  const x = c.getContext("2d")
  if (!x) throw new Error("This browser can't draw on a canvas")
  x.putImageData(new ImageData(new Uint8ClampedArray(pet.photo), pet.w, pet.h), 0, 0)
  return new Promise((resolve, reject) =>
    c.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("The photo could not be read"))),
      "image/jpeg",
      0.92
    )
  )
}

/** The pet's eyes and nose, or null when no believable face was found. */
export async function findFace(pet: Pet, progress: Progress): Promise<FacePoints | null> {
  progress("Finding the face…")
  const { face } = await sendToBox<{ face: FaceResult }>(
    "/utilities/faces",
    await photoJpeg(pet),
    progress,
    "Finding the face…"
  )
  if (!face.found) return null
  const pt = (p: number[]): Point => [p[0], p[1]]
  const gap = Math.hypot(face.rightEye[0] - face.leftEye[0], face.rightEye[1] - face.leftEye[1])
  const snap = (p: number[]) => snapToDark(pet.photo, pet.alphaEdit, pet.w, pet.h, pt(p), gap)
  const model = orderEyes({
    leftEye: pt(face.leftEye),
    rightEye: pt(face.rightEye),
    nose: pt(face.nose),
  })
  const nudged = orderEyes({
    leftEye: snap(face.leftEye),
    rightEye: snap(face.rightEye),
    nose: snap(face.nose),
  })
  return pickFace(model, nudged, pet.alphaEdit, pet.w, pet.h, face.box[2])
}
