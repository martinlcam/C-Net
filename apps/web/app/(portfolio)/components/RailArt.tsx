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
  /**
   * A row of the sheet's grid, both lines named (e.g. `lg:row-start-2 lg:row-end-3`): the
   * piece is laid over that row's part of the rail instead of inside the rail's box, which
   * spans every row, so `at` measures against the row and the piece can run its full height.
   */
  row?: string
}

type Art = {
  left: Piece[]
  right: Piece[]
  /** No rule across the rails above: they run on from the sheet before, as one strip. */
  joined?: boolean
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
const ARTS: Record<RailArtName, Art> = {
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
     edge with a gap between them and the sheet, so none of them meets the monk's boxes. The
     blue sits a little lower than the violet across from it, so the two do not pair up */
  lama: {
    left: [{ at: "left-0 w-1/2 top-36 h-96", fill: "blue" }],
    right: [{ at: "right-0 w-1/2 top-28 h-40", fill: "violet", cut: "bl" }],
  },
  /* blocks the height of the roll's own row, beside it but out of step with it and each
     other: the green climbs over the break into the sheet above (the 97px is the title strip
     and its line), the violet drops past the roll into the keys */
  lamaRoll: {
    left: [
      { at: "left-0 top-1/4 h-full w-1/2", row: "lg:row-start-2 lg:row-end-3", fill: "violet" },
    ],
    right: [
      {
        at: "right-0 top-[calc(-40%-97px)] h-full w-1/2",
        row: "lg:row-start-2 lg:row-end-3",
        fill: "green",
        cut: "bl",
      },
    ],
    joined: true,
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

type RailArtProps = { name: RailArtName; side: "left" | "right" }

/** The pieces for one side of a sheet, drawn inside its rail. */
export function RailArt({ name, side }: Readonly<RailArtProps>) {
  const art = ARTS[name]
  return (
    <>
      {/* the sheet above ends in a rule along its bottom edge: paper over it in the rail */}
      {art.joined && <span className="absolute inset-x-0 -top-px h-px bg-gc-page" />}
      {art[side]
        .filter((piece) => !piece.row)
        .map((piece) => (
          <RailPiece key={piece.at} piece={piece} />
        ))}
    </>
  )
}

/** The pieces that take a row of the sheet: siblings of the rail's box in the sheet's grid. */
export function RailRowArt({ name, side }: Readonly<RailArtProps>) {
  const column = side === "left" ? "lg:col-start-1 lg:col-end-2" : "lg:col-start-6 lg:col-end-7"
  return ARTS[name][side]
    .filter((piece) => piece.row)
    .map((piece) => (
      // absolute and placed in the grid: its containing block is that row of the rail. Every
      // line is named, as an absolute item's auto line is the sheet's own edge, not the next one
      <div
        key={piece.at}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 hidden lg:block ${column} ${piece.row}`}
      >
        <RailPiece piece={piece} />
      </div>
    ))
}
