/*
 * What the face of a box on the shelf shows. Every box wears a trace of its game's art (Martin's decision, as for the cartridge labels in cart-cover.ts): the game's
 * title logo, cut into its own pieces (lines, wordmark, number) and laid along the face to fill
 * it, reading down the spine as the drawn titles do, over a calm strip of its cover's artwork,
 * flattened to a few colours and traced to paths by scripts/jackbox-box-trace, the console's own
 * way. A traced box has no cap, foot or badge: its title says which game it is. Quiplash 3, which
 * Steam sells only inside Party Pack 7, is traced from Jackbox's own art on jackboxgames.com. A
 * box whose trace does not load keeps the drawn face (bookcase-layout.ts).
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
  pp1: { bg: "#c6cbd1" },
  pp2: { bg: "#56153d" },
  pp3: { bg: "#27241f" },
  pp4: { bg: "#13100e" },
  pp5: { bg: "#151a21" },
  pp6: { bg: "#8d667c" },
  pp7: { bg: "#98a5b2" },
  pp8: { bg: "#32685e" },
  pp9: { bg: "#986a64" },
  pp10: { bg: "#1f1e2a" },
  pp11: { bg: "#190e2b" },
  pp12: { bg: "#baa889" },
  "party-starter": { bg: "#12151f" },
  naughty: { bg: "#232223" },
  "survey-scramble": { bg: "#060a12" },
  quiplash: { bg: "#a8b5a7" },
  quiplash2: { bg: "#755823" },
  quiplash3: { bg: "#3e075d" },
  drawful2: { bg: "#e0e1eb" },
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
