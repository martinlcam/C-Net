/*
 * How each pack's cartridge label is set, so the cartridges are told apart at a glance by more
 * than their colour: what is drawn behind the title, how the title is lettered, and whether the
 * pack's number is the big thing on it. Each is a nod to what the pack's own cover is like (the
 * numbered party packs' tilted title beside a large number, Quiplash's speech bubble, Drawful's
 * pencil scribble), drawn here from scratch: none of it is Jackbox artwork.
 *
 * The eleven numbered party packs Martin owns wear their real cover instead (PICTURED), which is
 * Jackbox Games' artwork; the drawn label is what they fall back to, and what every other pack
 * on the shelf has.
 */

export type Backdrop =
  | "rays"
  | "halftone"
  | "split"
  | "zigzag"
  | "stars"
  | "drips"
  | "blobs"
  | "waves"
  | "confetti"
  | "grid"
  | "squiggle"
  | "rings"
  | "popper"
  | "tape"
  | "bars"
  | "bubble"
  | "globe"
  | "eyes"
  | "pencil"

/** shade: a drop shade; outline: a line round each letter; extrude: a deep shade; wobble: hand-set. */
export type Lettering = "shade" | "outline" | "extrude" | "wobble"

/**
 * What a cartridge's label is. "cover": the pack's own cover picture (public/jackbox/covers),
 * with the drawn label for a pack that has none or whose picture does not load. "drawn": every
 * label drawn in code, with no picture fetched. Change this one word to go back.
 */
export const CART_LABEL: "cover" | "drawn" = "cover"

type Pictured = {
  /** The cartridge's plastic: the cover's main colour, picked by eye. */
  shell: string
  /** The ring round the label: the cover's second colour, usually its number's. */
  ring: string
}

/**
 * The packs there is a cover picture for (docs/jackbox.md says where each came from and how it
 * was cut), and the colours their cartridges take from it.
 */
const PICTURED: Readonly<Record<string, Pictured>> = {
  pp1: { shell: "#9fb4c4", ring: "#1f5fd0" },
  pp2: { shell: "#e8152f", ring: "#ffb3c4" },
  pp3: { shell: "#17171b", ring: "#f4f4f0" },
  pp4: { shell: "#2b211d", ring: "#f29a1f" },
  pp5: { shell: "#22335e", ring: "#ffc21a" },
  pp6: { shell: "#f777c8", ring: "#45cdb6" },
  pp7: { shell: "#4a9ae8", ring: "#e3261c" },
  pp8: { shell: "#52e0c4", ring: "#ffe873" },
  pp9: { shell: "#cf86dc", ring: "#ff9a6b" },
  pp10: { shell: "#33284f", ring: "#f0457e" },
  pp11: { shell: "#43206b", ring: "#c95be0" },
}

export type Cover = {
  /** The cover picture's address, or null when the pack has none. */
  art: string | null
  /** The cartridge's colours under a cover picture; null with `art`, and the pack's own serve. */
  shell: string | null
  ring: string | null
  backdrop: Backdrop
  lettering: Lettering
  /** Degrees the title is turned; negative climbs to the right. */
  tilt: number
  /** Degrees the letters lean, as an italic does. */
  slant: number
}

/** The packs with a cover picture, for the tests and whoever lists them. */
export const PICTURED_IDS: readonly string[] = Object.keys(PICTURED)

/** How far a cover picture has come: not asked for, on its way, here, or not to be had. */
export type PictureState = "none" | "pending" | "ready" | "failed"

/**
 * What a cartridge shows for its label. The picture only once it is here; while it is on its
 * way the label is left blank in the cover's colours, so a drawn label never changes into a
 * picture before one's eyes; and the drawn label when there is no picture or it failed.
 */
export function labelShown(
  cover: Pick<Cover, "art">,
  state: PictureState,
  label: "cover" | "drawn" = CART_LABEL
): "picture" | "blank" | "drawn" {
  if (label === "drawn" || !cover.art || state === "failed" || state === "none") return "drawn"
  return state === "ready" ? "picture" : "blank"
}

type Drawn = Omit<Cover, "art" | "shell" | "ring">

const COVERS: Record<string, Drawn> = {
  pp1: { backdrop: "rays", lettering: "extrude", tilt: -6, slant: 0 },
  pp2: { backdrop: "halftone", lettering: "shade", tilt: 5, slant: 0 },
  pp3: { backdrop: "split", lettering: "extrude", tilt: -5, slant: 0 },
  pp4: { backdrop: "zigzag", lettering: "shade", tilt: -7, slant: -8 },
  pp5: { backdrop: "stars", lettering: "extrude", tilt: 4, slant: 0 },
  pp6: { backdrop: "drips", lettering: "shade", tilt: -4, slant: 0 },
  pp7: { backdrop: "blobs", lettering: "outline", tilt: -6, slant: -6 },
  pp8: { backdrop: "waves", lettering: "shade", tilt: 5, slant: 0 },
  pp9: { backdrop: "confetti", lettering: "outline", tilt: -5, slant: 0 },
  pp10: { backdrop: "grid", lettering: "outline", tilt: 0, slant: -10 },
  pp11: { backdrop: "squiggle", lettering: "shade", tilt: -6, slant: 0 },
  pp12: { backdrop: "rings", lettering: "extrude", tilt: 4, slant: 0 },
  "party-starter": { backdrop: "popper", lettering: "shade", tilt: -5, slant: 0 },
  naughty: { backdrop: "tape", lettering: "outline", tilt: 0, slant: 0 },
  "survey-scramble": { backdrop: "bars", lettering: "extrude", tilt: 0, slant: 0 },
  quiplash: { backdrop: "bubble", lettering: "shade", tilt: -4, slant: -10 },
  quiplash2: { backdrop: "globe", lettering: "shade", tilt: -4, slant: -10 },
  quiplash3: { backdrop: "eyes", lettering: "extrude", tilt: -4, slant: -10 },
  drawful2: { backdrop: "pencil", lettering: "wobble", tilt: -3, slant: 0 },
}

const SPARE: Drawn[] = [
  { backdrop: "rings", lettering: "shade", tilt: -4, slant: 0 },
  { backdrop: "confetti", lettering: "shade", tilt: 4, slant: 0 },
  { backdrop: "waves", lettering: "outline", tilt: -3, slant: 0 },
]

/** The cover of a pack: its own, or for a pack not listed, one of the plain ones, always the same. */
export function coverOf(id: string): Cover {
  const pictured = PICTURED[id]
  const picture = {
    art: pictured ? `/jackbox/covers/${id}.webp` : null,
    shell: pictured?.shell ?? null,
    ring: pictured?.ring ?? null,
  }
  const own = COVERS[id]
  if (own) return { ...own, ...picture }
  let sum = 0
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i)
  return { ...SPARE[sum % SPARE.length], ...picture }
}

export type NumeralSet = {
  /** Font size of the big number, in the label's units; 0 when the label has none. */
  size: number
  /** How much smaller the title is set, to leave the number its room. */
  titleScale: number
  /** The title keeps to the left, with the number beside it, instead of standing over it. */
  beside: boolean
}

/**
 * How the label shares its room between the title and the pack's number. A party pack has its
 * two words small on the left and the number large beside them; a numbered game (Quiplash 3) has
 * its name across the top and the number under it; an unnumbered one is all title.
 */
export function numeralSet(
  numeral: string | null,
  titleLines: number,
  titleHeight: number
): NumeralSet {
  if (!numeral) return { size: 0, titleScale: 1, beside: false }
  if (titleLines >= 2) {
    return {
      size: numeral.length > 1 ? 19 : 27,
      titleScale: numeral.length > 1 ? 0.6 : 0.68,
      beside: true,
    }
  }
  return { size: 17, titleScale: Math.min(1, 15 / Math.max(1, titleHeight)), beside: false }
}
