// The saved form of a pet: the same shape as the entries in the original presets.json
// (photo and cut-out mask as PNG data URLs), so the bundled samples, files saved to the vault
// and the "Export versions" download are all one format.

import type { Point } from "./core"

export type Params = {
  /** Silhouette corners: how far the outline may stray before a new corner, % of the diagonal. */
  eps: number
  /** Inner polygons: extra points inside the silhouette. */
  pts: number
  /** How strongly inner points go to the face and markings. */
  bias: number
  /** Shading from the photo, 0..1 (hidden in the original; kept at 0). */
  photo: number
  /** Blur for that photo shading (hidden in the original). */
  pblur: number
  /** Colour softness, % of the diagonal. */
  soft: number
  sat: number
  con: number
  /** Brightness lift, -40..40. */
  lift: number
  grain: number
  /** White sticker border in pixels, 0 = off. */
  border: number
}

export const DEFAULTS: Params = {
  eps: 1.4,
  pts: 3,
  bias: 0.75,
  photo: 0,
  pblur: 2.6,
  soft: 5,
  sat: 0.8,
  con: 1.08,
  lift: 30,
  grain: 1,
  border: 0,
}

export type Stroke = {
  pts: Point[]
  size: number
  soft: number
  color: string
  erase: boolean
  /** Set on strokes of a painted-on face, so a new face can replace them without touching other paint. */
  face?: FaceStyle
}

/** The three face styles, one per sample pet by @jeanxcrj. */
export const FACE_STYLES = ["fluffy", "pom", "tongue"] as const
export type FaceStyle = (typeof FACE_STYLES)[number]

/** Where the eyes and nose are, in the pet's own pixels. */
export type FacePoints = { leftEye: Point; rightEye: Point; nose: Point }

export type SavedPet = {
  id: string
  /** The board pet a version was saved from. */
  petId?: string
  name: string
  created: number
  w: number
  h: number
  params: Params
  strokes: Stroke[]
  seed: number
  /** Small PNG data URL for lists. */
  thumb?: string
  /** PNG data URL of the cropped photo. */
  photo: string
  /** PNG data URL of the cut-out mask (grey = alpha). */
  alpha: string
  /** Where it sits on the board, for board pets. */
  pos?: [number, number]
  size?: number
  z?: number
  /** The face found on the photo; null when it was looked for and not found. */
  face?: FacePoints | null
}

export type BoardSpot = { petId: string; pos?: [number, number]; size?: number; z?: number }

export const APP = "lowpoly-pets"

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
const isStr = (v: unknown): v is string => typeof v === "string"
const isPngUrl = (v: unknown): v is string => isStr(v) && v.startsWith("data:image/")
const isPoint = (v: unknown): v is Point => Array.isArray(v) && isNum(v[0]) && isNum(v[1])
const isFaceStyle = (v: unknown): v is FaceStyle => FACE_STYLES.includes(v as FaceStyle)

function parseFace(raw: unknown): FacePoints | null | undefined {
  if (raw === null) return null
  if (!raw || typeof raw !== "object") return undefined
  const { leftEye, rightEye, nose } = raw as Record<string, unknown>
  if (!isPoint(leftEye) || !isPoint(rightEye) || !isPoint(nose)) return undefined
  return {
    leftEye: [leftEye[0], leftEye[1]],
    rightEye: [rightEye[0], rightEye[1]],
    nose: [nose[0], nose[1]],
  }
}

/** Fill any missing or broken parameter from the defaults. */
export function withDefaults(params: unknown): Params {
  const p = (params && typeof params === "object" ? params : {}) as Record<string, unknown>
  const out = { ...DEFAULTS }
  for (const key of Object.keys(DEFAULTS) as (keyof Params)[]) {
    const v = p[key]
    if (isNum(v)) out[key] = v
  }
  return out
}

function parseStrokes(raw: unknown): Stroke[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((s) => {
    if (!s || typeof s !== "object") return []
    const o = s as Record<string, unknown>
    const pts = Array.isArray(o.pts)
      ? (o.pts.filter((p) => Array.isArray(p) && isNum(p[0]) && isNum(p[1])) as Point[])
      : []
    if (pts.length === 0 || !isNum(o.size) || !isStr(o.color)) return []
    return [
      {
        pts,
        size: o.size,
        soft: isNum(o.soft) ? o.soft : 0,
        color: o.color,
        erase: o.erase === true,
        ...(isFaceStyle(o.face) ? { face: o.face } : {}),
      },
    ]
  })
}

/** Read one saved pet, or null when the data isn't one. */
export function parseSavedPet(raw: unknown): SavedPet | null {
  if (!raw || typeof raw !== "object") return null
  const o = raw as Record<string, unknown>
  if (!isStr(o.id) || !isNum(o.w) || !isNum(o.h) || !isPngUrl(o.photo) || !isPngUrl(o.alpha)) {
    return null
  }
  const pos =
    Array.isArray(o.pos) && isNum(o.pos[0]) && isNum(o.pos[1])
      ? ([o.pos[0], o.pos[1]] as [number, number])
      : undefined
  return {
    id: o.id,
    petId: isStr(o.petId) ? o.petId : undefined,
    name: isStr(o.name) && o.name.trim() ? o.name : "pet",
    created: isNum(o.created) ? o.created : 0,
    w: o.w,
    h: o.h,
    params: withDefaults(o.params),
    strokes: parseStrokes(o.strokes),
    seed: isNum(o.seed) ? o.seed : 1,
    thumb: isPngUrl(o.thumb) ? o.thumb : undefined,
    photo: o.photo,
    alpha: o.alpha,
    pos,
    size: isNum(o.size) ? o.size : undefined,
    z: isNum(o.z) ? o.z : undefined,
    face: parseFace(o.face),
  }
}

export type PetFileKind = "pet" | "version"

/** The JSON written to the vault for one pet or one version. */
export function petFileBody(kind: PetFileKind, pet: SavedPet): string {
  return JSON.stringify({ app: APP, kind, pet })
}

/** Read a pet file from the vault; also accepts a bare saved pet. */
export function parsePetFile(raw: unknown): SavedPet | null {
  if (raw && typeof raw === "object" && "pet" in raw) {
    return parseSavedPet((raw as { pet: unknown }).pet)
  }
  return parseSavedPet(raw)
}

/** The bundled presets (or an "Export versions" file): its versions and board layout. */
export function parsePresets(raw: unknown): { versions: SavedPet[]; board: BoardSpot[] } {
  if (!raw || typeof raw !== "object") return { versions: [], board: [] }
  const o = raw as Record<string, unknown>
  const versions = Array.isArray(o.versions)
    ? o.versions.map(parseSavedPet).filter((v): v is SavedPet => v !== null)
    : []
  const board = Array.isArray(o.board)
    ? o.board.flatMap((b) => {
        if (!b || typeof b !== "object" || !isStr((b as BoardSpot).petId)) return []
        const s = b as BoardSpot
        return [{ petId: s.petId, pos: s.pos, size: s.size, z: s.z }]
      })
    : []
  return { versions, board }
}

/** A name that is safe as a file name in the vault. */
export function cleanName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
  return cleaned.slice(0, 80) || "pet"
}

/** One file per board pet; the id tail keeps two pets with the same name apart. */
export function petFileName(name: string, id: string): string {
  return `${cleanName(name)} (${id.slice(-5)}).pet.json`
}

export function isPetFileName(filename: string): boolean {
  return filename.endsWith(".pet.json")
}

export function versionFileName(versionName: string): string {
  return `${cleanName(versionName)}.json`
}

/** "Rex v3" when Rex already has two saved versions, as the original numbered them. */
export function nextVersionName(petName: string, existing: string[]): string {
  const n = existing.filter((v) => v.startsWith(petName)).length + 1
  return `${petName} v${n}`
}

/** A fresh id in the original's style: time, then a short random tail. */
export function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}
