/*
 * What the face of a box on the shelf shows. Party Packs 1 to 11 wear a trace of their real
 * cover (Martin's decision, as for the cartridge labels in cart-cover.ts): the part of the
 * cover with the title and the number, turned to read down the face as the drawn titles do,
 * flattened to a few colours and traced to paths by scripts/jackbox-box-trace, the console's own
 * way. Under it the box keeps its foot, in the cover's colours, with the number on it. Every
 * other pack, and one whose trace does not load, keeps the drawn face (bookcase-layout.ts).
 */

/**
 * "traced": the packs listed in TRACED wear their trace (public/jackbox/boxes). "drawn": every
 * box is drawn in code, with no picture fetched. Change this one word to go back.
 */
export const BOX_FACE: "traced" | "drawn" = "traced"

export type Traced = {
  /** The trace's own colour at its ends: the box's top, and the face while the trace loads. */
  bg: string
  /** The band at the foot, and the badge on it with the number: the cover's colours. */
  foot: string
  badge: string
}

/** Picked from each trace and its cover by eye; docs/jackbox.md says where each came from. */
const TRACED: Readonly<Record<string, Traced>> = {
  pp1: { bg: "#b3c2cb", foot: "#1f4fb0", badge: "#f4f4f0" },
  pp2: { bg: "#96054f", foot: "#2a0a24", badge: "#ff4f6d" },
  pp3: { bg: "#010101", foot: "#17171b", badge: "#f4f4f0" },
  pp4: { bg: "#030202", foot: "#17110f", badge: "#f29a1f" },
  pp5: { bg: "#0e1623", foot: "#0e1623", badge: "#ffc21a" },
  pp6: { bg: "#fb89ce", foot: "#1d1d26", badge: "#45cdb6" },
  pp7: { bg: "#1e7abe", foot: "#d8241b", badge: "#fff3d6" },
  pp8: { bg: "#60efc9", foot: "#145e52", badge: "#ffe873" },
  pp9: { bg: "#d183c4", foot: "#4a2466", badge: "#ffffff" },
  pp10: { bg: "#10292f", foot: "#2a2242", badge: "#ffe14d" },
  pp11: { bg: "#020202", foot: "#43206b", badge: "#f4f24a" },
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
