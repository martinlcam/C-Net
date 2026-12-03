import { describe, expect, it } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { InferenceSession } from "onnxruntime-node"
import sharp from "sharp"
import { detectFace, MODEL_PATH } from "./pet-face"

// The labelled photos live outside the repo (3.9 GB). Point PET_FACE_DATA at the unzipped
// PetFaceDetection folder to run these; without it they are skipped.
const DATA = process.env.PET_FACE_DATA ?? ""
const haveData = DATA !== "" && existsSync(join(DATA, "valid", "labels"))

type Label = { lx: number; ly: number; rx: number; ry: number; nx: number; ny: number }

/** The first `n` valid photos that have exactly one labelled face, with their labels. */
function labelled(n: number): { file: string; label: Label }[] {
  const out: { file: string; label: Label }[] = []
  for (const name of readdirSync(join(DATA, "valid", "labels")).sort()) {
    const lines = readFileSync(join(DATA, "valid", "labels", name), "utf8")
      .trim()
      .split("\n")
    if (lines.length !== 1) continue
    const v = lines[0].split(" ").map(Number)
    const base = name.replace(/\.txt$/, "")
    const image = readdirSync(join(DATA, "valid", "images")).find((f) => f.startsWith(`${base}.`))
    if (!image) continue
    out.push({
      file: join(DATA, "valid", "images", image),
      label: { lx: v[5], ly: v[6], rx: v[7], ry: v[8], nx: v[9], ny: v[10] },
    })
    if (out.length === n) break
  }
  return out
}

describe.skipIf(!haveData)("detectFace", async () => {
  const session = haveData ? await InferenceSession.create(MODEL_PATH) : (null as never)

  it("finds a face on a labelled valid photo, each point within a quarter eye gap", async () => {
    for (const { file, label } of labelled(3)) {
      const image = readFileSync(file)
      const { width = 0, height = 0 } = await sharp(image).metadata()
      const face = await detectFace(session, image)
      expect(face.found).toBe(true)
      if (!face.found) continue
      const gap = Math.hypot((label.rx - label.lx) * width, (label.ry - label.ly) * height)
      const off = (p: [number, number], x: number, y: number) =>
        Math.hypot(p[0] - x * width, p[1] - y * height) / gap
      expect(off(face.leftEye, label.lx, label.ly)).toBeLessThan(0.25)
      expect(off(face.rightEye, label.rx, label.ry)).toBeLessThan(0.25)
      expect(off(face.nose, label.nx, label.ny)).toBeLessThan(0.25)
    }
  })

  it("finds the face on dark-furred pets as reliably as the bar asks", async () => {
    // the first 20 labelled photos whose face box averages darker than 80 out of 255
    const dark: string[] = []
    for (const name of readdirSync(join(DATA, "valid", "labels")).sort()) {
      if (dark.length === 20) break
      const lines = readFileSync(join(DATA, "valid", "labels", name), "utf8")
        .trim()
        .split("\n")
      if (lines.length !== 1) continue
      const v = lines[0].split(" ").map(Number)
      const base = name.replace(/\.txt$/, "")
      const image = readdirSync(join(DATA, "valid", "images")).find((f) => f.startsWith(`${base}.`))
      if (!image) continue
      const file = join(DATA, "valid", "images", image)
      const { width = 0, height = 0 } = await sharp(file).metadata()
      const left = Math.max(0, Math.round((v[1] - v[3] / 2) * width))
      const top = Math.max(0, Math.round((v[2] - v[4] / 2) * height))
      const box = {
        left,
        top,
        width: Math.max(1, Math.min(width - left, Math.round(v[3] * width))),
        height: Math.max(1, Math.min(height - top, Math.round(v[4] * height))),
      }
      const { channels } = await sharp(file).rotate().extract(box).stats()
      const fur =
        channels.length >= 3
          ? 0.299 * channels[0].mean + 0.587 * channels[1].mean + 0.114 * channels[2].mean
          : channels[0].mean
      if (fur < 80) dark.push(file)
    }
    expect(dark.length).toBe(20)
    let found = 0
    for (const file of dark) if ((await detectFace(session, readFileSync(file))).found) found++
    // the bar is 85%: 17 of 20
    expect(found).toBeGreaterThanOrEqual(17)
  }, 60_000) // it reads many photos to find 20 dark ones

  it("finds nothing on a photo with no pet", async () => {
    // the dataset's negatives are COCO photos without animals, named 000000….jpg
    const negative = readdirSync(join(DATA, "train", "images")).find((f) => f.startsWith("000000"))
    const face = await detectFace(
      session,
      readFileSync(join(DATA, "train", "images", negative ?? ""))
    )
    expect(face.found).toBe(false)
  })

  it("returns pixels of the input, not the 416 square", async () => {
    const [{ file }] = labelled(1)
    const pet = await sharp(readFileSync(file)).resize({ height: 500 }).png().toBuffer()
    const { width = 0 } = await sharp(pet).metadata()
    const wide = await sharp({
      create: { width: 900, height: 500, channels: 3, background: { r: 114, g: 114, b: 114 } },
    })
      .composite([{ input: pet, left: Math.round((900 - width) / 2), top: 0 }])
      .jpeg()
      .toBuffer()
    const face = await detectFace(session, wide)
    expect(face.found).toBe(true)
    if (!face.found) return
    for (const [x, y] of [face.leftEye, face.rightEye, face.nose]) {
      expect(x).toBeGreaterThan((900 - width) / 2)
      expect(x).toBeLessThan((900 + width) / 2)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(500)
    }
  })
})
