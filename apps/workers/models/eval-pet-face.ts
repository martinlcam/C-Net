// Measures the pet-face model on the held-out photos and prints, for each score cut-off, how
// often it finds the face, how far off its points are, and how often a point is badly off.
//
//   bun apps/workers/models/eval-pet-face.ts <PetFaceDetection folder>
//
// Errors are measured in eye gaps (the distance between the labelled eyes), so a big face and
// a small face are judged the same way.

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { InferenceSession } from "onnxruntime-node"
import sharp from "sharp"
import { detectFace, MODEL_PATH } from "../src/workers/pet-face"

const root = process.argv[2]
if (!root) throw new Error("usage: bun eval-pet-face.ts <PetFaceDetection folder>")
const limit = Number(process.argv[3] ?? Infinity)

const session = await InferenceSession.create(MODEL_PATH)

type Row = { score: number; worst: number; mean: number }
const rows: Row[] = []
let labelled = 0
const images = readdirSync(join(root, "valid", "images"))
const byBase = new Map(images.map((f) => [f.replace(/\.[^.]+$/, ""), f]))
for (const name of readdirSync(join(root, "valid", "labels")).sort()) {
  if (labelled >= limit) break
  const lines = readFileSync(join(root, "valid", "labels", name), "utf8")
    .trim()
    .split("\n")
  if (lines.length !== 1 || lines[0] === "") continue
  const file = byBase.get(name.replace(/\.txt$/, ""))
  if (!file) continue
  labelled++
  const v = lines[0].split(" ").map(Number)
  const image = readFileSync(join(root, "valid", "images", file))
  const { width = 1, height = 1 } = await sharp(image).metadata()
  const truth: [number, number][] = [
    [v[5] * width, v[6] * height],
    [v[7] * width, v[8] * height],
    [v[9] * width, v[10] * height],
  ]
  const gap = Math.hypot(truth[1][0] - truth[0][0], truth[1][1] - truth[0][1])
  const face = await detectFace(session, image, 0) // score everything; pick the cut-off below
  if (!face.found || gap < 1) continue
  // the model's left/right may be swapped; the browser orders the eyes itself
  const asIs = [face.leftEye, face.rightEye, face.nose]
  const swapped = [face.rightEye, face.leftEye, face.nose]
  const errs = (pts: [number, number][]) =>
    pts.map((p, i) => Math.hypot(p[0] - truth[i][0], p[1] - truth[i][1]) / gap)
  const a = errs(asIs)
  const b = errs(swapped)
  const pick = Math.max(...a) <= Math.max(...b) ? a : b
  rows.push({ score: face.score, worst: Math.max(...pick), mean: pick.reduce((s, x) => s + x) / 3 })
  if (labelled % 500 === 0) console.error(`${labelled} photos…`)
}

// negatives: COCO photos without animals, from the training folder
let negatives = 0
const falseHits: number[] = []
for (const f of readdirSync(join(root, "train", "images"))) {
  if (!f.startsWith("000000") || negatives >= 500) continue
  negatives++
  const face = await detectFace(session, readFileSync(join(root, "train", "images", f)))
  if (face.found) falseHits.push(face.score)
}

const median = (xs: number[]) => {
  const s = [...xs].sort((x, y) => x - y)
  return s.length > 0 ? s[Math.floor(s.length / 2)] : Number.NaN
}
console.log(`labelled photos: ${labelled}, negatives: ${negatives}`)
console.log("cut-off  found   median-err  outliers(>0.5 gap)  false-hits")
for (let t = 0.1; t <= 0.901; t += 0.05) {
  const kept = rows.filter((r) => r.score >= t)
  const outliers = kept.filter((r) => r.worst > 0.5).length
  console.log(
    [
      t.toFixed(2).padEnd(8),
      `${((kept.length / labelled) * 100).toFixed(1)}%`.padEnd(8),
      median(kept.map((r) => r.mean))
        .toFixed(3)
        .padEnd(12),
      `${((outliers / Math.max(1, kept.length)) * 100).toFixed(1)}%`.padEnd(20),
      `${((falseHits.filter((s) => s >= t).length / Math.max(1, negatives)) * 100).toFixed(1)}%`,
    ].join("")
  )
}
