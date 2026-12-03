import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  cleanName,
  DEFAULTS,
  type FacePoints,
  isPetFileName,
  nextVersionName,
  parsePetFile,
  parsePresets,
  parseSavedPet,
  petFileBody,
  petFileName,
  type SavedPet,
  versionFileName,
  withDefaults,
} from "./saved"

const PNG = "data:image/png;base64,AAAA"
const pet = {
  id: "1796150753209-fycep",
  petId: "1796150554857-wt1xl",
  name: "Rex v1",
  created: 1796150753209,
  w: 478,
  h: 608,
  params: { ...DEFAULTS, eps: 0.75 },
  strokes: [{ pts: [[1, 2]], size: 4, soft: 1, color: "#000", erase: false }],
  seed: 42,
  photo: PNG,
  alpha: PNG,
}

describe("the bundled presets", () => {
  const raw = JSON.parse(
    readFileSync(join(import.meta.dir, "../../public/tools/lowpoly-pets/presets.json"), "utf8")
  )

  it("read as three sample pets with their photos and masks", () => {
    const { versions } = parsePresets(raw)
    expect(versions).toHaveLength(3)
    for (const v of versions) {
      expect(v.photo.startsWith("data:image/")).toBe(true)
      expect(v.alpha.startsWith("data:image/")).toBe(true)
      expect(v.w).toBeGreaterThan(0)
      expect(v.params.sat).toBeGreaterThan(0)
    }
  })
})

describe("parseSavedPet", () => {
  it("keeps a valid pet", () => {
    const p = parseSavedPet(pet)
    expect(p?.name).toBe("Rex v1")
    expect(p?.params.eps).toBe(0.75)
    expect(p?.strokes).toHaveLength(1)
  })

  it("refuses data without a photo or mask", () => {
    expect(parseSavedPet({ ...pet, photo: undefined })).toBeNull()
    expect(parseSavedPet({ ...pet, alpha: "not a png" })).toBeNull()
    expect(parseSavedPet(null)).toBeNull()
  })

  it("drops broken strokes and fills missing parameters", () => {
    const p = parseSavedPet({ ...pet, params: { eps: "x", sat: 1.2 }, strokes: [{ pts: [] }, 5] })
    expect(p?.params).toEqual({ ...DEFAULTS, sat: 1.2 })
    expect(p?.strokes).toEqual([])
  })
})

describe("pet files", () => {
  it("round-trip through the vault body", () => {
    expect(parsePetFile(JSON.parse(petFileBody("pet", parseSavedPet(pet) as SavedPet)))?.id).toBe(
      pet.id
    )
  })

  it("also accept a bare saved pet", () => {
    expect(parsePetFile(pet)?.id).toBe(pet.id)
  })

  it("are named after the pet with the id tail, and recognised by their ending", () => {
    expect(petFileName("Rex", pet.id)).toBe("Rex (fycep).pet.json")
    expect(isPetFileName("Rex (fycep).pet.json")).toBe(true)
    expect(isPetFileName("Rex v1.json")).toBe(false)
    expect(versionFileName("Rex v2")).toBe("Rex v2.json")
  })
})

describe("names", () => {
  it("strip characters a file name can't hold", () => {
    expect(cleanName('a/b\\c:d*e?"f<g>h|i')).toBe("a-b-c-d-e-f-g-h-i")
    expect(cleanName("   ")).toBe("pet")
  })

  it("number versions the way the original did", () => {
    expect(nextVersionName("Rex", [])).toBe("Rex v1")
    expect(nextVersionName("Rex", ["Rex v1", "Rex v2", "Milo v1"])).toBe("Rex v3")
  })

  it("fill unknown parameters from the defaults", () => {
    expect(withDefaults(undefined)).toEqual(DEFAULTS)
  })
})

describe("face strokes and face points", () => {
  it("keeps a stroke's face style and ignores an unknown one", () => {
    const strokes = [
      { pts: [[1, 2]], size: 4, soft: 1, color: "#000", erase: false, face: "pom" },
      { pts: [[1, 2]], size: 4, soft: 1, color: "#000", erase: false, face: "sparkly" },
    ]
    const p = parseSavedPet({ ...pet, strokes })
    expect(p?.strokes[0].face).toBe("pom")
    expect(p?.strokes[1].face).toBeUndefined()
  })

  it("loads a pet with face points, and one without", () => {
    const face: FacePoints = { leftEye: [10, 20], rightEye: [40, 20], nose: [25, 40] }
    expect(parseSavedPet({ ...pet, face })?.face).toEqual(face)
    expect(parseSavedPet({ ...pet, face: null })?.face).toBeNull()
    expect(parseSavedPet(pet)?.face).toBeUndefined()
    expect(parseSavedPet({ ...pet, face: { leftEye: [1] } })?.face).toBeUndefined()
  })
})
