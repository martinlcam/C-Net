/*
 * What the face of a box on the shelf shows. Party Packs 1 to 11 wear a trace of their real
 * art (Martin's decision, as for the cartridge labels in cart-cover.ts): the pack's whole title
 * logo, number and all, turned to read down the face as the drawn titles do, over a quiet strip
 * of its cover's artwork, flattened to a few colours and traced to paths by
 * scripts/jackbox-box-trace, the console's own way. The logo fills the face from top to bottom:
 * a traced box has no foot and no badge, its title says which pack it is. Every other pack, and
 * one whose trace does not load, keeps the drawn face (bookcase-layout.ts).
 */

/**
 * "traced": the packs listed in TRACED wear their trace (public/jackbox/boxes). "drawn": every
 * box is drawn in code, with no picture fetched. Change this one word to go back.
 */
export const BOX_FACE: "traced" | "drawn" = "traced"

export type Traced = {
  /** The trace's own colour at its top end: the box's top, and the face while the trace loads. */
  bg: string
}

/** The colour at each trace's top, as the script writes it to meta.json. */
const TRACED: Readonly<Record<string, Traced>> = {
  pp1: { bg: "#9aa3aa" },
  pp2: { bg: "#5c0940" },
  pp3: { bg: "#24231f" },
  pp4: { bg: "#0e0c0a" },
  pp5: { bg: "#10151b" },
  pp6: { bg: "#93637b" },
  pp7: { bg: "#7a8897" },
  pp8: { bg: "#2e695f" },
  pp9: { bg: "#9d6b63" },
  pp10: { bg: "#1f1b28" },
  pp11: { bg: "#150d26" },
}

export const TRACED_IDS: readonly string[] = Object.keys(TRACED)

export type BoxFace = Traced & {
  /** The trace's address. */
  art: string
}

/** The traced face of a pack's box, or null when it is drawn. */
export function boxFaceOf(id: string, face: "traced" | "drawn" = BOX_FACE): BoxFace | null {
  const traced = TRACED[id]
  if (face === "drawn" || !traced) return null
  return { ...traced, art: `/jackbox/boxes/${id}.svg` }
}
