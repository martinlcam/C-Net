/*
 * What stands in a sheet's two side rails. Each sheet picks one arrangement,
 * so no two look alike: narrow bars, small enclosed boxes, and blocks with a
 * corner cut at 45°.
 */

type Accent = "green" | "blue" | "violet"
type Corner = "tl" | "tr" | "bl" | "br"

type Piece = {
  /** Where it sits in the rail and how big it is (Tailwind position and size classes). */
  at: string
  fill: Accent
  /** One corner cut off at 45°. */
  cut?: Corner
  /** A small half-filled circle drawn in the middle of the piece. */
  mark?: boolean
}

export type RailArtName =
  | "pillar"
  | "notch"
  | "ledger"
  | "signal"
  | "index"
  | "draft"
  | "pulse"
  | "lama"
  | "lamaRoll"

const fills: Record<Accent, string> = {
  green: "bg-gc-green",
  blue: "bg-gc-blue",
  violet: "bg-gc-violet",
}

const CUT = "14px"
const far = `calc(100% - ${CUT})`
const cuts: Record<Corner, string> = {
  tl: `polygon(${CUT} 0, 100% 0, 100% 100%, 0 100%, 0 ${CUT})`,
  tr: `polygon(0 0, ${far} 0, 100% ${CUT}, 100% 100%, 0 100%)`,
  bl: `polygon(0 0, 100% 0, 100% 100%, ${CUT} 100%, 0 ${far})`,
  br: `polygon(0 0, 100% 0, 100% ${far}, ${far} 100%, 0 100%)`,
}

/* in the left rail the inner edge is the right one (`-right-px` laps the grid
   line); in the right rail it is the left one. A block against the sheet's
   bottom laps that line too (`-bottom-px`), or the two would draw double */
const ARTS: Record<RailArtName, { left: Piece[]; right: Piece[] }> = {
  pillar: {
    left: [{ at: "top-24 -right-px size-11", fill: "green", mark: true }],
    right: [{ at: "top-8 -left-px h-[52%] w-11", fill: "violet", cut: "tr" }],
  },
  notch: {
    left: [{ at: "left-0 -right-px -bottom-px h-44", fill: "blue", cut: "tr" }],
    right: [{ at: "top-24 -left-px size-11", fill: "green" }],
  },
  ledger: {
    left: [{ at: "top-24 -right-px size-11", fill: "violet" }],
    right: [{ at: "-left-px right-0 top-24 h-16", fill: "green", cut: "bl" }],
  },
  signal: {
    left: [{ at: "top-24 -right-px h-64 w-11", fill: "blue" }],
    right: [{ at: "-left-px right-0 -bottom-px h-56", fill: "violet", cut: "tl" }],
  },
  index: {
    left: [{ at: "top-24 -right-px h-36 w-11", fill: "green" }],
    right: [{ at: "-left-px right-0 top-64 h-72", fill: "blue", cut: "br" }],
  },
  draft: {
    left: [{ at: "-top-(--sh-reach-left) -right-px h-80 w-11", fill: "green" }],
    right: [{ at: "-left-px right-0 top-40 h-48", fill: "blue", cut: "bl" }],
  },
  pulse: {
    left: [{ at: "left-0 -right-px top-28 h-40", fill: "violet", cut: "br" }],
    right: [{ at: "-top-(--sh-reach) -left-px h-96 w-11", fill: "blue" }],
  },
  /* the Delay Lama page's own: pulse and ledger at half a rail wide, held against the window's
     edge with a gap between them and the sheet, so none of them meets the monk's boxes */
  lama: {
    left: [{ at: "left-0 w-1/2 top-28 h-40", fill: "violet", cut: "br" }],
    right: [{ at: "-top-(--sh-reach) right-0 h-96 w-1/2", fill: "blue" }],
  },
  lamaRoll: {
    left: [{ at: "top-24 left-0 h-11 w-1/2", fill: "violet" }],
    right: [{ at: "right-0 w-1/2 top-24 h-16", fill: "green", cut: "bl" }],
  },
}

/* a circle with its left half filled: drawn here, so it stays sharp at any size */
function HalfMark() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="absolute top-1/2 left-1/2 size-[18px] -translate-x-1/2 -translate-y-1/2 text-gc-ink"
      aria-hidden="true"
    >
      <path d="M10 2a8 8 0 0 0 0 16Z" fill="currentColor" />
      <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function RailPiece({ piece }: Readonly<{ piece: Piece }>) {
  const { at, fill, cut, mark } = piece

  // a cut corner has no border to draw, so the black shape sits a hairline
  // larger behind the coloured one
  if (cut) {
    const clipPath = cuts[cut]
    return (
      <span className={`absolute bg-gc-ink ${at}`} style={{ clipPath }}>
        <span className={`absolute inset-px ${fills[fill]}`} style={{ clipPath }} />
        {mark && <HalfMark />}
      </span>
    )
  }

  return (
    <span className={`absolute border border-gc-ink ${fills[fill]} ${at}`}>
      {mark && <HalfMark />}
    </span>
  )
}

/** The pieces for one side of a sheet. */
export function RailArt({ name, side }: { name: RailArtName; side: "left" | "right" }) {
  return ARTS[name][side].map((piece) => <RailPiece key={piece.at} piece={piece} />)
}
