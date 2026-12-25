/*
 * The measures of the console's picture and its cartridge, and the sums the page needs, kept
 * apart from the drawing (console-art.tsx) so they can be tested.
 *
 * The picture is Martin's own (an isometric console with a cartridge standing in its slot,
 * 740 x 740), traced to vectors and cut into layers: docs/jackbox.md says how, and
 * scripts/jackbox-console-trace is what did it. Every length here is in that picture's own
 * pixels, read off the trace, and nothing here moves or redraws any of it.
 */

/** The sheet the traced layers are in, by id (public/jackbox/console.svg). */
export const SHEET = "/jackbox/console.svg"

/** The part of the 740 x 740 picture the stage shows: the console, and the room over it the
 * cartridge hangs in before it goes in. */
export const VIEW = { x: 85, y: 30, width: 570, height: 606 }

/** The cartridge's whole drawing as it stands in the slot, foot and all: the box its element
 * fills. */
export const CART_VIEW = { x: 304.2, y: 111, width: 248.8, height: 315.8 }

/** Width over height of the cartridge's element. */
export const CART_ASPECT = CART_VIEW.width / CART_VIEW.height

/** How far above its seat the cartridge hangs before it goes in and after it comes out: its
 * foot is clear of the slot, and of the block beside it. */
export const CART_RISE = 74

/** How much of the cartridge is under the slot's front wall once it is home. */
export const CART_SUNK = 31

/** How far down from where it hangs it goes: pushed most of the way, then the last click home. */
export const CART_DROP = {
  seating: CART_RISE - 7,
  home: CART_RISE,
  /** A machine error leaves it half out. */
  fault: CART_RISE - 20,
}

/**
 * What stands in front of the cartridge: everything under the top of the slot's front wall
 * (the line running down to the right) and under the top of the block beside it (the line
 * running up from there). The body is drawn again inside this shape, over the cartridge.
 */
export const FRONT_CLIP: readonly (readonly [number, number])[] = [
  [-10, 106.2],
  [484.3, 381],
  [750, 203.3],
  [750, 750],
  [-10, 750],
]

/** The top of the slot's front wall at `x`: where the cartridge's face goes out of sight. */
export function slotLine(x: number): number {
  const [[x0, y0], [x1, y1], [x2, y2]] = FRONT_CLIP
  return x <= x1 ? y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) : y1 + ((y2 - y1) * (x - x1)) / (x2 - x1)
}

/**
 * The cartridge's label: the panel inside its ring, which is a parallelogram in the picture's
 * plane. Its left edge is upright, `height` tall from (`x`, `y`); its top and bottom run
 * `width` across and fall `slope` for every pixel across.
 */
export const LABEL = { x: 330.25, y: 173.87, width: 147.75, height: 125.43, slope: 0.565 }

/** The cover pictures' own size (docs/jackbox.md). */
export const COVER_SIZE = { width: 480, height: 460 }

/**
 * The affine transform that lays a picture of `size` onto the label: its corners on the
 * label's corners, so it lies in the plane the label is drawn in. An SVG `matrix(...)`.
 */
export function labelMatrix(size: { width: number; height: number } = COVER_SIZE): string {
  const a = LABEL.width / size.width
  const b = (LABEL.slope * LABEL.width) / size.width
  const d = LABEL.height / size.height
  return `matrix(${round(a)} ${round(b)} 0 ${round(d)} ${LABEL.x} ${LABEL.y})`
}

/** Where a point of the label's own plane is in the picture (0,0 top left; 1,1 bottom right). */
export function onLabel(across: number, down: number): [number, number] {
  return [
    round(LABEL.x + across * LABEL.width),
    round(LABEL.y + across * LABEL.width * LABEL.slope + down * LABEL.height),
  ]
}

/** The two round keys on the deck: the middle of each one's top, and the box round all of it. */
export const EJECT_KEY = { x: 306.6, y: 448.3, box: [283, 433, 332, 475.5] as const }
export const PLAY_KEY = { x: 359.5, y: 476.2, box: [334.8, 460.8, 385.5, 503.2] as const }

/** How far a key's top goes down under a press: less than its side is tall. */
export const KEY_TRAVEL = 3

const round = (n: number) => Math.round(n * 10000) / 10000

/** A length of the picture as a share of the view's width or height, for CSS. */
export const across = (x: number) => `${round(((x - VIEW.x) / VIEW.width) * 100)}%`
export const down = (y: number) => `${round(((y - VIEW.y) / VIEW.height) * 100)}%`

/** The cartridge's element where it hangs above the slot: shares of the view. */
export const CART_BOX = {
  left: across(CART_VIEW.x),
  top: down(CART_VIEW.y - CART_RISE),
  width: `${round((CART_VIEW.width / VIEW.width) * 100)}%`,
  height: `${round((CART_VIEW.height / VIEW.height) * 100)}%`,
}

/**
 * How many screen pixels one pixel of the picture is, on a screen of this size: the view is as
 * large as fits. The CSS (.set) does the same sum.
 */
export function unitOn(width: number, height: number): number {
  return Math.min(width / VIEW.width, height / VIEW.height)
}

/**
 * The real buttons over the two keys, as CSS on the view (whose `--u` is one pixel of the
 * picture). Each is the key's own box, grown to `least` screen pixels where the picture is
 * small. The two stand 53 pixels of the picture apart, so they grow away from each other and
 * never overlap: eject keeps its right edge and grows to the left, play keeps its left edge
 * and grows to the right. Both are centred on their key's height (translate: 0 -50%).
 */
export function keyHit(key: "eject" | "play", least = 44): Record<string, string> {
  const [x0, y0, x1, y1] = key === "eject" ? EJECT_KEY.box : PLAY_KEY.box
  const units = (n: number) => `calc(var(--u) * ${round(n)})`
  const size = {
    width: `max(${least}px, ${units(x1 - x0)})`,
    height: `max(${least}px, ${units(y1 - y0)})`,
    top: units((y0 + y1) / 2 - VIEW.y),
  }
  return key === "eject"
    ? { ...size, right: units(VIEW.x + VIEW.width - x1) }
    : { ...size, left: units(x0 - VIEW.x) }
}

type Rgb = [number, number, number]

function rgbOf(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1]
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as Rgb
}

const hexOf = (c: Rgb) =>
  `#${c
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`

const blend = (a: Rgb, b: Rgb, t: number): Rgb =>
  [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as Rgb

/** The picture's own cartridge: a light face, a middling top, a dark side, a ring. */
export const CART_OWN = { face: "#eab780", top: "#7e9fb8", side: "#42425e", ring: "#83a27e" }

export type CartTint = { face: string; top: string; side: string; ring: string }

const PAPER: Rgb = [255, 244, 230]
const INK: Rgb = [24, 22, 38]

/**
 * A pack's cartridge colours: flat tones of its one `shell` colour that keep the picture's
 * order of light and dark (the face lightest, the top between, the side darkest), and its
 * `ring`. A colour that cannot be read leaves the picture's own.
 */
export function cartTint(
  shell: string | null | undefined,
  ring: string | null | undefined
): CartTint {
  const s = shell ? rgbOf(shell) : null
  const r = ring ? rgbOf(ring) : null
  if (!s) return { ...CART_OWN, ring: r ? hexOf(r) : CART_OWN.ring }
  return {
    face: hexOf(blend(s, PAPER, 0.34)),
    top: hexOf(blend(s, PAPER, 0.08)),
    side: hexOf(blend(s, INK, 0.52)),
    ring: r ? hexOf(r) : CART_OWN.ring,
  }
}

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
