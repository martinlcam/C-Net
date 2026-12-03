import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  checkFace,
  darkFurHighlights,
  type FaceKit,
  type FacePoints,
  faceOf,
  orderEyes,
  pickFace,
  placeKit,
  snapToDark,
  withFace,
} from "./face"
import { FACE_KITS } from "./face-kit"
import type { Stroke } from "./saved"

const face: FacePoints = { leftEye: [200, 200], rightEye: [300, 200], nose: [250, 270] }

/** A w×h photo of one grey level, with a fully kept cut-out. */
function flat(w: number, h: number, grey: number) {
  const photo = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    photo[i * 4] = photo[i * 4 + 1] = photo[i * 4 + 2] = grey
    photo[i * 4 + 3] = 255
  }
  return { photo, alpha: new Uint8Array(w * h).fill(255) }
}

describe("orderEyes", () => {
  it("orders eyes so the nose is on the kit's side", () => {
    const swapped = { ...face, leftEye: face.rightEye, rightEye: face.leftEye }
    expect(orderEyes(swapped)).toEqual(face)
    expect(orderEyes(face)).toEqual(face)
  })
})

describe("snapToDark", () => {
  it("snaps to a dark spot near the point", () => {
    const { photo, alpha } = flat(100, 100, 255)
    for (let y = 0; y < 100; y++)
      for (let x = 0; x < 100; x++)
        if ((x - 52) ** 2 + (y - 40) ** 2 <= 9)
          photo.fill(0, (y * 100 + x) * 4, (y * 100 + x) * 4 + 3)
    const [x, y] = snapToDark(photo, alpha, 100, 100, [47, 44], 30)
    expect(Math.abs(x - 52)).toBeLessThanOrEqual(1)
    expect(Math.abs(y - 40)).toBeLessThanOrEqual(1)
  })

  it("keeps the point when nothing is clearly darker", () => {
    const { photo, alpha } = flat(100, 100, 128)
    expect(snapToDark(photo, alpha, 100, 100, [47, 44], 30)).toEqual([47, 44])
  })
})

describe("checkFace", () => {
  const { alpha } = flat(500, 500, 200)

  it("accepts a sensible face", () => {
    expect(checkFace(face, alpha, 500, 500)).toBeNull()
  })

  it("rejects a side-on face: eyes close together for the width of the face", () => {
    // the eyes are 100 apart; a front-on face that wide is about 290 across
    expect(checkFace(face, alpha, 500, 500, 290)).toBeNull()
    // the same eyes on a face 600 across: one eye is hidden and the model guessed it
    expect(checkFace(face, alpha, 500, 500, 600)).toBe("the face is turned side-on")
  })

  it("rejects eyes closer than 4% of the pet", () => {
    const close = { leftEye: [240, 200], rightEye: [255, 200], nose: [247, 210] } as FacePoints
    expect(checkFace(close, alpha, 500, 500)).not.toBeNull()
  })

  it("rejects eyes further apart than 60% of the pet", () => {
    const wide = { leftEye: [10, 200], rightEye: [490, 200], nose: [250, 500] } as FacePoints
    expect(checkFace(wide, alpha, 500, 500)).not.toBeNull()
  })

  it("rejects a point outside the cut-out", () => {
    const holed = new Uint8Array(alpha)
    holed[270 * 500 + 250] = 0
    expect(checkFace(face, holed, 500, 500)).not.toBeNull()
  })

  it("rejects a nose on the eye line or too far from it", () => {
    expect(checkFace({ ...face, nose: [250, 215] }, alpha, 500, 500)).not.toBeNull()
    expect(checkFace({ ...face, nose: [250, 360] }, alpha, 500, 500)).not.toBeNull()
    expect(checkFace({ ...face, nose: [320, 270] }, alpha, 500, 500)).not.toBeNull()
  })

  it("accepts a face turned 90 degrees", () => {
    const turned = { leftEye: [100, 100], rightEye: [100, 200], nose: [40, 150] } as FacePoints
    expect(checkFace(turned, alpha, 500, 500)).toBeNull()
  })
})

describe("placeKit", () => {
  const kit: FaceKit = {
    style: "pom",
    label: "Pom",
    strokes: [
      {
        pts: [
          [0, 0],
          [1, 0],
          [0.5, 1],
        ],
        size: 0.1,
        soft: 0.05,
        color: "#2a1a14",
      },
    ],
    thumb: { sample: "x", box: [0, 0, 1, 1], picture: "" },
  }

  it("maps the kit's anchors onto the found points", () => {
    const wide = { leftEye: [100, 100], rightEye: [300, 100], nose: [200, 220] } as FacePoints
    const [s] = placeKit(kit, wide)
    expect(s.pts).toEqual([
      [100, 100],
      [300, 100],
      [200, 220],
    ])
    expect(s.size).toBeCloseTo(20)
    expect(s.soft).toBeCloseTo(10)
    expect(s.face).toBe("pom")
    expect(s.erase).toBe(false)
  })
})

describe("withFace", () => {
  it("keeps the person's strokes and replaces only face strokes", () => {
    const mine: Stroke = { pts: [[1, 1]], size: 3, soft: 0, color: "#f00", erase: false }
    const oldFace: Stroke = { ...mine, color: "#000", face: "fluffy" }
    const newFace: Stroke = { ...mine, color: "#111", face: "pom" }
    expect(withFace([mine, oldFace], [newFace])).toEqual([mine, newFace])
    expect(withFace([mine, oldFace], [])).toEqual([mine])
  })
})

describe("darkFurHighlights", () => {
  it("adds one soft white stroke under each eye on dark fur", () => {
    const { photo } = flat(500, 500, 30)
    const out = darkFurHighlights(photo, 500, 500, face, "fluffy")
    expect(out).toHaveLength(2)
    for (const s of out) {
      expect(s.color).toBe("rgba(255,255,255,0.4)")
      expect(s.face).toBe("fluffy")
      // below its eye: the face's "down" is +y here
      expect(s.pts[0][1]).toBeGreaterThan(200)
    }
  })

  it("adds nothing on light fur", () => {
    const { photo } = flat(500, 500, 220)
    expect(darkFurHighlights(photo, 500, 500, face, "fluffy")).toEqual([])
  })
})

describe("FACE_KITS", () => {
  const presets = JSON.parse(
    readFileSync(join(import.meta.dir, "../../public/tools/lowpoly-pets/presets.json"), "utf8")
  ) as { versions: { name: string; strokes: Stroke[] }[] }
  const sampleFor = (name: string) => {
    // macOS puts a narrow no-break space before "PM" in screenshot names
    const plain = (s: string) => s.replace(/\s/g, " ")
    const v = presets.versions.find((x) => plain(x.name) === plain(name))
    if (!v) throw new Error(`no sample called ${name}`)
    return v
  }

  it("comes in the order fluffy, pom, tongue", () => {
    expect(FACE_KITS.map((k) => k.style)).toEqual(["fluffy", "pom", "tongue"])
  })

  it("each face kit re-creates her sample face", () => {
    for (const kit of FACE_KITS) {
      const hers = sampleFor(kit.thumb.sample).strokes
      let next = 0
      for (const placed of placeKit(kit, kit.anchors)) {
        // her face strokes, in the order she painted them, each within half a pixel
        const close = (s: Stroke) =>
          s.color === placed.color &&
          s.pts.length === placed.pts.length &&
          Math.abs(s.size - placed.size) < 0.5 &&
          Math.abs(s.soft - placed.soft) < 0.5 &&
          s.pts.every(
            (p, i) =>
              Math.abs(p[0] - placed.pts[i][0]) < 0.5 && Math.abs(p[1] - placed.pts[i][1]) < 0.5
          )
        while (next < hers.length && !close(hers[next])) next++
        expect(next).toBeLessThan(hers.length)
        next++
      }
    }
  })

  it("each face kit carries its own picture of her face, for its button", () => {
    // the buttons can't rely on her samples being loaded: they only load on a first visit
    for (const kit of FACE_KITS) expect(kit.thumb.picture).toStartWith("data:image/png;base64,")
  })

  it("the fluffy kit has no paw or erase strokes", () => {
    const fluffy = FACE_KITS.find((k) => k.style === "fluffy")
    if (!fluffy) throw new Error("no fluffy kit")
    const placed = placeKit(fluffy, fluffy.anchors)
    expect(placed.some((s) => s.erase)).toBe(false)
    // her white paw strokes sit at y 472–524 on the sample
    expect(placed.some((s) => s.pts.some((p) => p[1] > 400))).toBe(false)
  })
})

describe("faceOf", () => {
  const points: FacePoints = { leftEye: [10, 10], rightEye: [30, 10], nose: [20, 20] }

  it("asks again when no face was found before, even one saved as none", async () => {
    let asked = 0
    const find = async () => {
      asked++
      return null
    }
    const pet: { face?: FacePoints | null } = { face: null }
    expect(await faceOf(pet, find)).toBeNull()
    expect(await faceOf(pet, find)).toBeNull()
    expect(asked).toBe(2)
  })

  it("asks only once when a face was found", async () => {
    let asked = 0
    const find = async () => {
      asked++
      return points
    }
    const pet: { face?: FacePoints | null } = {}
    await faceOf(pet, find)
    expect(await faceOf(pet, find)).toEqual(points)
    expect(asked).toBe(1)
    expect(pet.face).toEqual(points)
  })
})

describe("pickFace", () => {
  const { alpha } = flat(500, 500, 200)
  const nudgedWell: FacePoints = { leftEye: [202, 198], rightEye: [298, 202], nose: [251, 268] }
  // the nudge pulled one eye inward and the nose sideways, onto shadows
  const nudgedBadly: FacePoints = { leftEye: [240, 190], rightEye: [298, 202], nose: [330, 270] }

  it("uses the nudged points when they pass the checks", () => {
    expect(pickFace(face, nudgedWell, alpha, 500, 500, 290)).toEqual(nudgedWell)
  })

  it("falls back to the model's points when the nudge breaks the face", () => {
    expect(checkFace(nudgedBadly, alpha, 500, 500, 290)).not.toBeNull()
    expect(pickFace(face, nudgedBadly, alpha, 500, 500, 290)).toEqual(face)
  })

  it("gives no face when neither set passes", () => {
    const sideOn: FacePoints = { leftEye: [200, 200], rightEye: [230, 200], nose: [215, 230] }
    expect(pickFace(sideOn, sideOn, alpha, 500, 500, 290)).toBeNull()
  })
})
