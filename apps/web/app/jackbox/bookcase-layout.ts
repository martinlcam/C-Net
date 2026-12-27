import type { JackboxPack } from "@cnet/core/jackbox/packs"
import { type BoxFace, boxFaceOf } from "./box-face"
import { type Cover, coverOf } from "./cart-cover"

/*
 * Where each pack stands on the drawn shelf and how its box looks. Everything is seeded by the
 * pack id, so a box keeps its size, colours and lean from one render, poll and visit to the next.
 * Lengths are in cqi: hundredths of a cubby's inner width, so a cubby scales as one picture.
 */

export type Motif = "rings" | "zigzag" | "dots" | "bolt" | "spark" | "squares" | "wave" | "peaks"
export type Pattern = "none" | "grid" | "stripes" | "dots"

export type Palette = {
  /** The box's colour. */
  bg: string
  /** The title. */
  ink: string
  /** The badge, the motif and the pattern. */
  accent: string
  /** The title's drop shade. */
  shade: string
}

export type BoxLook = {
  palette: Palette
  motif: Motif
  pattern: Pattern
  /** The publisher strip at the top: white with dark ink, or black with light. */
  strip: "light" | "dark"
  /** The band at the foot that holds the badge, and the badge's colours on it. */
  foot: string
  badgeBg: string
  badgeInk: string
  /** Spine width and box height, in cqi. */
  width: number
  height: number
  /** How much of the box's top shows, as a share of its height (percent). */
  top: number
  /** Where the shrink-wrap catches the light, across the spine (percent). */
  sheen: number
  main: string
  sub: string | null
  /** The big number under the title, for the numbered packs. */
  numeral: string | null
  badge: string
  /** How the pack's cartridge label is set (cart-cover.ts). */
  cover: Cover
  /**
   * The traced cover the box's face wears, with its own colours, or null (box-face.ts). The
   * rest of the look is the drawn face, which a box falls back to if the trace will not load.
   */
  face: BoxFace | null
}

export type Pose = "stand" | "lie" | "gap"

export type Placed = {
  pack: JackboxPack
  look: BoxLook
  pose: Pose
  /** Degrees; negative leans left. */
  lean: number
  /** The bottom corner it leans on. */
  pivot: "left" | "right"
  /** Room left before it, in cqi, so a leaning box has somewhere to lean from. */
  before: number
}

export type Cubby = { standing: Placed[]; lying: Placed[] }

/** The inside of a cubby, width 100cqi: its height, and the padding either side of the row. */
export const CUBBY_HEIGHT = 92
export const ROW_INSET = 3
export const BOX_GAP = 0.6
const ROW_WIDTH = 100 - ROW_INSET * 2
const LYING_LENGTH = 52
const PER_CUBBY = 5

const PALETTES: Record<string, Palette> = {
  pp1: { bg: "#ff7a12", ink: "#141414", accent: "#c4f53b", shade: "#8a3300" },
  pp2: { bg: "#a6f0da", ink: "#ff3d98", accent: "#2b2a8f", shade: "#2b2a8f" },
  pp3: { bg: "#1f7cf0", ink: "#101010", accent: "#ff3b2f", shade: "#0b2f66" },
  pp4: { bg: "#ff3fa4", ink: "#ffffff", accent: "#ffe14d", shade: "#7a0a45" },
  pp5: { bg: "#ffd60a", ink: "#ffffff", accent: "#e01f7a", shade: "#c2410c" },
  pp6: { bg: "#e8261c", ink: "#ffd60a", accent: "#141414", shade: "#5c0905" },
  pp7: { bg: "#6b2fd6", ink: "#ffffff", accent: "#ff9be0", shade: "#26085e" },
  pp8: { bg: "#12a150", ink: "#ffffff", accent: "#ffe14d", shade: "#04381a" },
  pp9: { bg: "#11c5e6", ink: "#0d1b4d", accent: "#ff4f6d", shade: "#ffffff" },
  pp10: { bg: "#1a1a1a", ink: "#ff3b2f", accent: "#ffd60a", shade: "#5c0905" },
  pp11: { bg: "#b6f23a", ink: "#1a1a1a", accent: "#7a2fff", shade: "#ffffff" },
  pp12: { bg: "#1c2a7a", ink: "#ffd60a", accent: "#ff5fa8", shade: "#05092e" },
  "party-starter": { bg: "#ff5f57", ink: "#ffffff", accent: "#1a1a1a", shade: "#7a1410" },
  naughty: { bg: "#9e0e5f", ink: "#ffb800", accent: "#ffffff", shade: "#3d0022" },
  "survey-scramble": { bg: "#7cc8ff", ink: "#e8261c", accent: "#141414", shade: "#ffffff" },
  quiplash: { bg: "#ff4d00", ink: "#ffffff", accent: "#141414", shade: "#6b1d00" },
  quiplash2: { bg: "#00a3a3", ink: "#fff59d", accent: "#ff3fa4", shade: "#00403f" },
  quiplash3: { bg: "#b14dff", ink: "#ffffff", accent: "#c4f53b", shade: "#40107a" },
  drawful2: { bg: "#ffe8b0", ink: "#e8261c", accent: "#1f7cf0", shade: "#ffffff" },
}

const SPARE: Palette[] = Object.values(PALETTES)
const MOTIFS: Motif[] = ["rings", "zigzag", "dots", "bolt", "spark", "squares", "wave", "peaks"]
const PATTERNS: Pattern[] = ["none", "grid", "stripes", "none", "dots"]

/** FNV-1a, then mulberry32: a small, steady stream of numbers in [0, 1) for one id. */
export function seeded(id: string): () => number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = <T>(r: () => number, from: readonly T[]): T => from[Math.floor(r() * from.length)]

/** "Quiplash 2 InterLASHional" reads QUIPLASH down the spine, InterLASHional beside it, 2 at the foot. */
export function spineWords(
  pack: JackboxPack,
  split = false
): Pick<BoxLook, "main" | "sub" | "numeral" | "badge"> {
  const m = /^(.*?)\s+(\d+)(?:\s+(.+))?$/.exec(pack.title)
  const words = m ? { main: m[1], sub: m[3] ?? null, numeral: m[2], badge: m[2] } : null
  const out = words ?? { main: pack.title, sub: null, numeral: null, badge: pack.mark }
  // Some two-word titles run as a big word with the second set smaller beside it.
  const parts = out.main.split(" ")
  if (split && !out.sub && parts.length === 2) {
    return { ...out, main: parts[0], sub: parts[1].toUpperCase() }
  }
  return out
}

export function boxLook(pack: JackboxPack): BoxLook {
  const r = seeded(pack.id)
  const palette = PALETTES[pack.id] ?? pick(r, SPARE)
  const motif = pick(r, MOTIFS)
  const pattern = pick(r, PATTERNS)
  const strip = r() < 0.55 ? "light" : "dark"
  const foot = r() < 0.7 ? "#141414" : palette.shade
  const badgeBg =
    [palette.accent, palette.ink, palette.bg, "#ffffff"].find((c) => contrast(c, foot) >= 3) ??
    "#ffffff"
  const badgeInk =
    contrast(badgeBg, "#141414") > contrast(badgeBg, "#ffffff") ? "#141414" : "#ffffff"
  return {
    palette,
    motif,
    pattern,
    strip,
    foot,
    badgeBg,
    badgeInk,
    width: round(15.5 + r() * 4.5),
    height: round(70 + r() * 16),
    top: round(1.4 + r() * 1.4),
    sheen: Math.round(18 + r() * 50),
    ...spineWords(pack, r() < 0.4),
    cover: coverOf(pack.id),
    face: boxFaceOf(pack.id),
  }
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16)
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
}

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const round = (n: number) => Math.round(n * 10) / 10
const deg = (rad: number) => round((rad * 180) / Math.PI)

/** Cubbies come in pairs, so two columns never leave a hole; the packs share them out evenly. */
export function cubbyCount(packs: number): number {
  const n = Math.max(1, Math.ceil(packs / PER_CUBBY))
  return n > 1 && n % 2 === 1 ? n + 1 : n
}

/**
 * `airborne` is the loaded pack while it is in the air between the shelf and the machine: a
 * box that lies in a stack then keeps its place there, as a gap, for the flight to find.
 */
export function layoutShelf(
  packs: readonly JackboxPack[],
  loaded: string | null,
  airborne: string | null = null
): Cubby[] {
  const count = cubbyCount(packs.length)
  const base = Math.floor(packs.length / count)
  const extra = packs.length % count
  const cubbies: Cubby[] = []
  let at = 0
  for (let c = 0; c < count; c++) {
    const size = base + (c < extra ? 1 : 0)
    cubbies.push(arrange(packs.slice(at, at + size), loaded, airborne, c))
    at += size
  }
  return cubbies
}

function place(pack: JackboxPack, loaded: string | null): Placed {
  return {
    pack,
    look: boxLook(pack),
    pose: pack.id === loaded ? "gap" : "stand",
    lean: 0,
    pivot: "left",
    before: 0,
  }
}

function arrange(
  packs: JackboxPack[],
  loaded: string | null,
  airborne: string | null,
  index: number
): Cubby {
  const all = packs.map((p) => place(p, loaded))
  // A cubby short of boxes lays its last one or two down flat, stacked, as a real shelf does.
  const lie = all.length >= 3 && all.length < PER_CUBBY ? Math.min(2, all.length - 2) : 0
  const standing = all.slice(0, all.length - lie)
  // A lying box that is in the machine leaves no gap, as the stack closes up; its place is
  // kept only while it is in the air, to set off from and to land on.
  const lying = all
    .slice(all.length - lie)
    .filter((p) => p.pose !== "gap" || p.pack.id === airborne)
    .map((p) => (p.pose === "gap" ? p : { ...p, pose: "lie" as const }))

  const gap = standing.findIndex((p) => p.pose === "gap")
  if (gap >= 0) {
    leanIntoGap(standing, gap)
    return { standing, lying }
  }

  const used =
    standing.reduce((sum, p) => sum + p.look.width, 0) +
    BOX_GAP * Math.max(0, standing.length - 1) +
    (lying.length > 0 ? LYING_LENGTH + BOX_GAP : 0)
  const spare = ROW_WIDTH - used
  const r = seeded(`cubby-${index}-${packs[0]?.id ?? ""}`)
  if (standing.length >= 2 && spare >= 5 && r() < 0.8) {
    const room = Math.min(spare - 1.5, 6.5)
    const atEnd = lying.length > 0 || r() < 0.6
    if (atEnd) {
      // The last box leans left onto its neighbour, its foot slid out to the right.
      const box = standing[standing.length - 1]
      const by = standing[standing.length - 2]
      const contact = Math.min(box.look.height, by.look.height)
      box.before = round(room)
      box.lean = -deg(Math.atan(room / contact))
      box.pivot = "left"
    } else {
      // The first box leans right onto the second, from a little way in off the side wall.
      const box = standing[0]
      const by = standing[1]
      const contact = Math.min(box.look.height, by.look.height)
      by.before = round(room)
      box.lean = deg(Math.atan(room / contact))
      box.pivot = "right"
    }
  }
  return { standing, lying }
}

/** The loaded pack's neighbours lean into the room it left. */
function leanIntoGap(row: Placed[], gap: number): void {
  const width = row[gap].look.width + BOX_GAP
  const left = row[gap - 1]
  const right = row[gap + 1]
  const share = left && right ? width * 0.46 : width * 0.85
  if (left) {
    left.lean = deg(Math.asin(Math.min(0.6, share / left.look.height)))
    left.pivot = "right"
  }
  if (right) {
    right.lean = -deg(Math.asin(Math.min(0.6, share / right.look.height)))
    right.pivot = "left"
  }
}

/** Font size for a title of `chars` letters running down a face, in the face's own cq units. */
export function titleSize(chars: number, widthShare: number, lengthShare: number): string {
  const byLength = lengthShare / Math.max(4, chars * 0.47)
  return `min(${widthShare}cqw, ${round(byLength)}cqh)`
}

export const LYING = { length: LYING_LENGTH }
