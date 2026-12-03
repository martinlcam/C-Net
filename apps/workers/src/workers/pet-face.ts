// Finds a dog's or cat's face in a photo: its box, left eye, right eye and nose. The model is a
// small YOLO pose model trained for Low Poly Pets (see models/README.md); this file only feeds
// it a photo and reads its answer back in the photo's own pixels.

import { fileURLToPath } from "node:url"
import { type InferenceSession, Tensor } from "onnxruntime-node"
import sharp from "sharp"

export type Pt = [number, number]
export type FaceResult =
  | { found: false }
  | {
      found: true
      score: number
      box: [number, number, number, number]
      leftEye: Pt
      rightEye: Pt
      nose: Pt
    }

/** The model's input is a square of this many pixels. */
const SIZE = 416
/** Faces the model is less sure of than this are treated as no face at all. */
export const MIN_SCORE = 0.75

// two levels up from this file: src/workers when run from source, dist/workers once built
export const MODEL_PATH = fileURLToPath(new URL("../../models/pet-face.onnx", import.meta.url))

/** Find the most likely pet face in an image (any format sharp reads). */
export async function detectFace(
  session: InferenceSession,
  image: Buffer,
  minScore = MIN_SCORE
): Promise<FaceResult> {
  const { data, info } = await sharp(image)
    .rotate()
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const scale = Math.min(SIZE / info.width, SIZE / info.height)
  const w = Math.round(info.width * scale)
  const h = Math.round(info.height * scale)
  const padX = Math.floor((SIZE - w) / 2)
  const padY = Math.floor((SIZE - h) / 2)
  // letterbox: the photo shrunk to fit, centred on grey, the way the model was trained
  const square = await sharp(data, { raw: info })
    .resize(w, h)
    .extend({
      left: padX,
      right: SIZE - w - padX,
      top: padY,
      bottom: SIZE - h - padY,
      background: { r: 114, g: 114, b: 114 },
    })
    .raw()
    .toBuffer()

  const pixels = new Float32Array(3 * SIZE * SIZE)
  for (let i = 0; i < SIZE * SIZE; i++) {
    pixels[i] = square[i * 3] / 255
    pixels[SIZE * SIZE + i] = square[i * 3 + 1] / 255
    pixels[2 * SIZE * SIZE + i] = square[i * 3 + 2] / 255
  }
  const output = await session.run({
    [session.inputNames[0]]: new Tensor("float32", pixels, [1, 3, SIZE, SIZE]),
  })
  const out = output[session.outputNames[0]]
  // rows: 4 box numbers, 2 class scores (dog, cat), then x, y for left eye, right eye, nose
  const [, rows, n] = out.dims as number[]
  const v = out.data as Float32Array
  const at = (row: number, col: number) => v[row * n + col]
  let best = -1
  let score = 0
  for (let c = 0; c < n; c++) {
    const s = Math.max(at(4, c), at(5, c))
    if (s > score) {
      score = s
      best = c
    }
  }
  if (best < 0 || score < minScore || rows < 12) return { found: false }
  const back = (x: number, y: number): Pt => [(x - padX) / scale, (y - padY) / scale]
  const [cx, cy] = back(at(0, best), at(1, best))
  const bw = at(2, best) / scale
  const bh = at(3, best) / scale
  return {
    found: true,
    score,
    box: [cx - bw / 2, cy - bh / 2, bw, bh],
    leftEye: back(at(6, best), at(7, best)),
    rightEye: back(at(8, best), at(9, best)),
    nose: back(at(10, best), at(11, best)),
  }
}
