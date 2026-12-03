// Turns @jeanxcrj's three sample pets into the three face styles for Low Poly Pets.
//
//   bun apps/workers/models/measure-face-kit.ts <folder for debug pictures>
//
// For each sample it finds her pet's eyes and nose (the same model and checks the app uses),
// lists every stroke she painted with its distance from the face, and saves a debug picture.
// It then writes apps/web/lib/lowpoly/face-kit.ts: her face strokes, re-expressed relative to
// the eyes and nose, so the app can lay the same face onto any pet.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { InferenceSession } from "onnxruntime-node"
import sharp from "sharp"
import type { Point } from "../../web/lib/lowpoly/core"
import { type FacePoints, orderEyes, snapToDark } from "../../web/lib/lowpoly/face"
import type { SavedPet } from "../../web/lib/lowpoly/saved"
import { detectFace, MODEL_PATH } from "../src/workers/pet-face"

const out = process.argv[2]
if (!out) throw new Error("usage: bun measure-face-kit.ts <folder for debug pictures>")
mkdirSync(out, { recursive: true })

const web = join(import.meta.dir, "../../web")
const presets = JSON.parse(
  readFileSync(join(web, "public/tools/lowpoly-pets/presets.json"), "utf8")
)
const versions: SavedPet[] = presets.versions

const STYLES = [
  { style: "fluffy", label: "Fluffy", sample: "Screenshot 2026-12-01 at 1.42.33 PM v1" },
  { style: "pom", label: "Pom", sample: "Screenshot 2026-12-01 at 1.25.39 PM v2" },
  { style: "tongue", label: "Tongue", sample: "Screenshot 2026-12-01 at 1.26.30 PM v1" },
] as const

/**
 * Which of her strokes make up each face, by index into the sample's strokes. The rule picks
 * strokes that aren't erasing and are centred within 1.3 eye gaps of the middle of the eyes;
 * the lists below are that rule's picks, checked against the debug pictures, with one change:
 * fluffy leaves out #12, the white shine on one ear (its twin on the other ear, #11, is just
 * past 1.3 gaps). Ear shine belongs to that dog's fur, not to the face. `null` means "use the
 * rule".
 */
const CHOSEN: Record<string, number[] | null> = {
  fluffy: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 15, 16, 17, 23, 24, 25, 26, 27],
  pom: [0, 1, 2, 3, 4, 5, 6],
  tongue: [0, 1, 2, 3, 4, 5, 6],
}

/**
 * Her eyes and nose, pinned by hand where the model's points miss her painted ones; `null`
 * means use what the model finds.
 */
const ANCHORS: Record<string, FacePoints | null> = { fluffy: null, pom: null, tongue: null }

const fromDataUrl = (url: string) => Buffer.from(url.slice(url.indexOf(",") + 1), "base64")
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
const round = (x: number) => Math.round(x * 10000) / 10000

const session = await InferenceSession.create(MODEL_PATH)
const kits: unknown[] = []

for (const { style, label, sample } of STYLES) {
  // macOS puts a narrow no-break space before "PM" in screenshot names
  const v = versions.find((x) => x.name.replace(/\s/g, " ") === sample)
  if (!v) throw new Error(`no sample called ${sample}`)
  const photoPng = fromDataUrl(v.photo)
  const rgba = new Uint8ClampedArray(
    await sharp(photoPng).resize(v.w, v.h).ensureAlpha().raw().toBuffer()
  )
  const alphaRgb = await sharp(fromDataUrl(v.alpha)).resize(v.w, v.h).removeAlpha().raw().toBuffer()
  const alpha = new Uint8Array(v.w * v.h)
  for (let i = 0; i < alpha.length; i++) alpha[i] = alphaRgb[i * 3]

  let anchors = ANCHORS[style]
  if (!anchors) {
    const face = await detectFace(session, photoPng)
    if (!face.found) throw new Error(`no face found on ${sample}; pin ANCHORS.${style} by hand`)
    const gap = Math.hypot(face.rightEye[0] - face.leftEye[0], face.rightEye[1] - face.leftEye[1])
    const snap = (p: Point) => snapToDark(rgba, alpha, v.w, v.h, p, gap)
    anchors = orderEyes({
      leftEye: snap(face.leftEye),
      rightEye: snap(face.rightEye),
      nose: snap(face.nose),
    })
  }
  const { leftEye: L, rightEye: R, nose: N } = anchors
  const M: Point = [(L[0] + R[0]) / 2, (L[1] + R[1]) / 2]
  const e1 = sub(R, L)
  const e2 = sub(N, M)
  const gap = Math.hypot(e1[0], e1[1])
  const det = e1[0] * e2[1] - e1[1] * e2[0]
  // p = L + a·e1 + b·e2, solved for (a, b)
  const toFace = (p: Point): Point => {
    const d = sub(p, L)
    return [round((d[0] * e2[1] - d[1] * e2[0]) / det), round((e1[0] * d[1] - e1[1] * d[0]) / det)]
  }

  console.log(`\n== ${style} (${sample}), ${v.w}×${v.h}`)
  console.log(
    `   eyes ${L.map(Math.round)} / ${R.map(Math.round)}, nose ${N.map(Math.round)}, gap ${gap.toFixed(1)}`
  )
  const byRule: number[] = []
  v.strokes.forEach((s, i) => {
    const cx = s.pts.reduce((t, p) => t + p[0], 0) / s.pts.length
    const cy = s.pts.reduce((t, p) => t + p[1], 0) / s.pts.length
    const dist = Math.hypot(cx - M[0], cy - M[1]) / gap
    if (!s.erase && dist <= 1.3) byRule.push(i)
    console.log(
      `   #${String(i).padStart(2)} ${s.color.padEnd(22)} ${s.erase ? "erase" : "paint"} size ${s.size.toFixed(1).padStart(5)} at ${dist.toFixed(2)} gaps`
    )
  })
  const chosen = CHOSEN[style] ?? byRule
  console.log(`   face strokes: ${chosen.join(", ")}`)

  // debug picture: her strokes' centres (green = face, red = left out) and the found points
  const marks = v.strokes.map((s, i) => {
    const cx = s.pts.reduce((t, p) => t + p[0], 0) / s.pts.length
    const cy = s.pts.reduce((t, p) => t + p[1], 0) / s.pts.length
    const c = chosen.includes(i) ? "lime" : "red"
    return `<circle cx="${cx}" cy="${cy}" r="4" fill="${c}"/><text x="${cx + 5}" y="${cy - 5}" font-size="12" fill="${c}">${i}</text>`
  })
  const points = [L, R, N].map(
    (p) => `<circle cx="${p[0]}" cy="${p[1]}" r="8" fill="none" stroke="cyan" stroke-width="3"/>`
  )
  const svg = `<svg width="${v.w}" height="${v.h}" xmlns="http://www.w3.org/2000/svg">${marks.join("")}${points.join("")}</svg>`
  await sharp(photoPng)
    .resize(v.w, v.h)
    .composite([{ input: Buffer.from(svg) }])
    .png()
    .toFile(join(out, `kit-${style}.png`))

  const half = gap * 1.4
  const x0 = Math.max(0, M[0] - half)
  const y0 = Math.max(0, M[1] - half)
  const box = [x0, y0, Math.min(v.w, M[0] + half) - x0, Math.min(v.h, M[1] + half) - y0].map(
    Math.round
  )

  // her finished face, cut from the small picture of her sample, for the style's button
  if (!v.thumb) throw new Error(`${sample} has no picture`)
  const small = fromDataUrl(v.thumb)
  const { width: tw = 0, height: th = 0 } = await sharp(small).metadata()
  const s = tw / v.w
  const left = Math.max(0, Math.round(box[0] * s))
  const top = Math.max(0, Math.round(box[1] * s))
  const crop = await sharp(small)
    .extract({
      left,
      top,
      width: Math.min(tw - left, Math.round(box[2] * s)),
      height: Math.min(th - top, Math.round(box[3] * s)),
    })
    .png()
    .toBuffer()

  kits.push({
    style,
    label,
    strokes: chosen.map((i) => {
      const s = v.strokes[i]
      return {
        pts: s.pts.map(toFace),
        size: round(s.size / gap),
        soft: round(s.soft / gap),
        color: s.color,
      }
    }),
    thumb: {
      // her real name for the sample, which the studio matches exactly
      sample: v.name,
      box,
      picture: `data:image/png;base64,${crop.toString("base64")}`,
    },
    // her own anchors, so the tests can check the style re-creates her face
    anchors: { leftEye: L.map(round), rightEye: R.map(round), nose: N.map(round) },
  })
}

const file = `// The three face styles for Low Poly Pets, one per sample pet by @jeanxcrj: her own face
// strokes, re-expressed relative to each pet's eyes and nose so they can be laid onto any pet.
// Generated by apps/workers/models/measure-face-kit.ts; don't edit by hand.
// biome-ignore-all lint/suspicious/noApproximativeNumericConstant: stroke data, not maths constants

import type { FaceKit, FacePoints } from "./face"

export const FACE_KITS: (FaceKit & { anchors: FacePoints })[] = ${JSON.stringify(kits)}
`
const target = join(web, "lib/lowpoly/face-kit.ts")
writeFileSync(target, file)
console.log(`\nwrote ${target}`)
