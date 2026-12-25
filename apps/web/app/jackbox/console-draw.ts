import type { BoxLook } from "./bookcase-layout"

/*
 * The measurements of the drawn console and its cartridge, and the sums the drawing needs, kept
 * apart from the drawing (console-art.tsx) so they can be tested. Lengths are units of the
 * 320 x 180 picture.
 *
 * The machine is the one in Martin's reference picture, turned to face the viewer. The view is
 * oblique: the front of the machine and the cartridge's label face the viewer flat, so a title
 * reads straight and a cartridge goes in straight down; the deck and the right side run back
 * from them, up and a little to the right.
 */

/** How far one unit of depth moves a point across and up the picture. */
export const DEPTH = { x: 0.16, y: 0.5 }

/**
 * The machine: its front face, the heights of its parts, and how deep each part runs. It is
 * about as deep as it is wide, as the reference is, and the cartridge is nearly half its width:
 * a compact box, not a slab.
 */
export const BODY = {
  left: 87,
  width: 134,
  /** Where it stands on the table. */
  bottom: 168,
  /** The coloured stripe it stands on, where the front face starts, */
  base: 5,
  /** and the top of the front face, where the deck starts. */
  height: 30,
  /** The deck is this wide, from the left; the stepped block takes the rest. */
  deck: 112,
  /** The deck runs flat this deep, then sweeps up */
  step: 40,
  /** over this much depth */
  sweep: 12,
  /** by this much, */
  rise: 12,
  /** and its upper part, with the slot in it, runs to the back. */
  depth: 84,
}

/**
 * The block down the right side, a little lower than the deck all the way: low at the front,
 * then stepped up, where the deck's sweep ends, to stand beside the slot at the back.
 */
export const BLOCK = { low: 25, high: 37, step: BODY.step + BODY.sweep }

/**
 * How high the deck is, `depth` back from the front: flat, then the sweep up to the part the
 * slot is in. The sweep is a quarter of a round: it leaves the flat with no corner, steepens, and
 * ends at a crisp edge, as the reference's deck does.
 */
export function deckZ(depth: number): number {
  const t = Math.min(1, Math.max(0, (depth - BODY.step) / BODY.sweep))
  return BODY.height + BODY.rise * (1 - Math.sqrt(1 - t * t))
}

/**
 * The cartridge. Its label face is `width` by `height`; `depth` is how thick it is, seen as its
 * top and its right side. `sunk` of its height is in the slot once it is home, and it hangs
 * `clear` above the slot before it goes in and after it comes out.
 */
export const CART = {
  width: 62,
  height: 78,
  depth: 12,
  /** How far along the machine's front its left edge is: it stands in the middle of the deck, */
  left: (BODY.deck - 62) / 2,
  /** and how deep on the deck its label face stands. */
  at: 60,
  sunk: 16,
  clear: 4,
}

/** The cartridge's thickness as it is seen: across, and up. */
export const CART_BACK = { x: CART.depth * DEPTH.x, y: CART.depth * DEPTH.y }

/** Room left around the cartridge's drawing for its outline. */
export const CART_PAD = 1.5

/** The cartridge's whole drawing (its face, top and side): the box its element fills. */
export const CART_VIEW = {
  x: -CART_PAD,
  y: -CART_BACK.y - CART_PAD,
  width: CART.width + CART_BACK.x + CART_PAD * 2,
  height: CART.height + CART_BACK.y + CART_PAD * 2,
}

/** Width over height of the cartridge's element. */
export const CART_ASPECT = CART_VIEW.width / CART_VIEW.height

/** The top of the deck's front edge, and of its upper part where the slot is cut. */
export const DECK_Y = BODY.bottom - BODY.height
export const SLOT_Y = DECK_Y - BODY.rise - CART.at * DEPTH.y

/** Where the cartridge's face is in the picture while it hangs above the slot. */
export const CART_HUNG = {
  x: BODY.left + CART.left + CART.at * DEPTH.x,
  y: SLOT_Y - CART.clear - CART.height,
}

/** How far down it goes, in units: pushed most of the way, then the last click home. */
export const CART_DROP = {
  seating: CART.clear + CART.sunk - 3,
  home: CART.clear + CART.sunk,
  /** A machine error leaves it half out. */
  fault: CART.clear + CART.sunk * 0.3,
}

const round = (n: number) => Math.round(n * 100) / 100

/** A point of the machine: `x` along its front, `depth` back from it, `z` up from the table. */
export function at(x: number, depth: number, z: number): [number, number] {
  return [round(BODY.left + x + depth * DEPTH.x), round(BODY.bottom - z - depth * DEPTH.y)]
}

/**
 * A closed path through the points with every corner rounded by `radius` (or by half the
 * shorter side that meets there, when that is less). One radius serves every corner; a list
 * gives each point its own, in order, and a point past the end of the list is left sharp.
 */
export function roundedPath(
  points: readonly (readonly [number, number])[],
  radius: number | readonly number[]
): string {
  const n = points.length
  if (n < 3) return ""
  const parts: string[] = []
  for (let i = 0; i < n; i++) {
    const [px, py] = points[(i + n - 1) % n]
    const [cx, cy] = points[i]
    const [nx, ny] = points[(i + 1) % n]
    const before = Math.hypot(px - cx, py - cy)
    const after = Math.hypot(nx - cx, ny - cy)
    const wanted = typeof radius === "number" ? radius : (radius[i] ?? 0)
    const r = Math.min(wanted, before / 2, after / 2)
    const ax = cx + ((px - cx) / before) * r
    const ay = cy + ((py - cy) / before) * r
    const bx = cx + ((nx - cx) / after) * r
    const by = cy + ((ny - cy) / after) * r
    parts.push(
      `${i === 0 ? "M" : "L"}${round(ax)} ${round(ay)} Q${cx} ${cy} ${round(bx)} ${round(by)}`
    )
  }
  return `${parts.join(" ")} Z`
}

export type LabelLine = {
  text: string
  /** Font size, in units. */
  size: number
  /** The baseline, down from the top of the label's title area. */
  y: number
  /** The small line under the title (a subtitle), set in the plain face. */
  small: boolean
}

/** The title area on the label, in units, and how wide a letter of each face runs to its size. */
const TITLE = { width: 44, height: 30, max: 15, min: 4.5, gap: 1.5 }
const LETTER = { title: 0.5, small: 0.62 }
/** A line's letters stand this much of its size tall. */
const CAP = 0.78

/**
 * The picked pack's title as the cartridge's label sets it: the spine's words, one to a line,
 * each as large as the label's width lets it be, and all of them shrunk together if they would
 * not fit its height. "Quiplash 2 InterLASHional" is QUIPLASH over a small INTERLASHIONAL; its
 * number is on the badge beside the stripes.
 */
export function cartLabel(look: Pick<BoxLook, "main" | "sub">): LabelLine[] {
  const words = look.main.toUpperCase().split(/\s+/).filter(Boolean)
  // More than two words would be a column of small print: the last ones share a line.
  const lines = words.length > 2 ? [words[0], words.slice(1).join(" ")] : words
  const set = lines.map((text) => ({
    text,
    small: false,
    size: Math.min(TITLE.max, TITLE.width / (Math.max(3, text.length) * LETTER.title)),
  }))
  if (look.sub) {
    const text = look.sub.toUpperCase()
    const size = Math.min(TITLE.max * 0.45, TITLE.width / (Math.max(3, text.length) * LETTER.small))
    set.push({ text, small: true, size })
  }
  const tall = set.reduce((sum, l) => sum + l.size * CAP, 0) + TITLE.gap * (set.length - 1)
  const fit = Math.min(1, TITLE.height / tall)
  let y = (TITLE.height - tall * fit) / 2
  return set.map((line) => {
    const size = Math.max(TITLE.min, round(line.size * fit))
    y += size * CAP
    const out = { text: line.text, size, y: round(y), small: line.small }
    y += TITLE.gap * fit
    return out
  })
}

export const LABEL_TITLE = { width: TITLE.width, height: TITLE.height }

/**
 * How much of a cartridge the box in the air is, `t` of the way from one shape to the other
 * (0: the box as it stands on the shelf, spine out; 1: the cartridge). It turns to show its
 * face through the middle of the flight, and is wholly one or the other at each end, where it
 * has to match what is standing there.
 */
export function turnAt(from: number, to: number, t: number): number {
  const p = Math.min(1, Math.max(0, (t - 0.15) / 0.6))
  const eased = p * p * (3 - 2 * p)
  return from + (to - from) * eased
}

/** Width over height of the thing in the air, `turn` of the way from the box to the cartridge. */
export function aspectAt(boxAspect: number, turn: number): number {
  return boxAspect + (CART_ASPECT - boxAspect) * turn
}
