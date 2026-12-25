import { type CSSProperties, type ReactNode, useRef } from "react"
import type { BoxLook } from "./bookcase-layout"
import { type Backdrop, CART_LABEL, labelShown, numeralSet } from "./cart-cover"
import css from "./console.module.css"
import {
  at,
  BLOCK,
  BODY,
  CART,
  CART_BACK,
  CART_HUNG,
  CART_VIEW,
  cartLabel,
  DEPTH,
  deckZ,
  LABEL_TITLE,
  roundedPath,
  SLOT_Y,
} from "./console-draw"
import { coverFailed, useCoverPicture } from "./cover-load"

/*
 * The console and its cartridge, drawn after the picture Martin gave: the same machine (a
 * rounded deck that sweeps up to the slot at the back, an inset panel with a d-pad, a window,
 * two round keys and three short lines, a front lip with a slot light and three dots, a darker
 * stepped block down the right side, a base band, and a tall cartridge with a vented top), turned
 * to face the viewer. Flat neon colour inside thin light outlines; the colours are the scene's
 * (console.module.css), the cartridge's are the picked pack's own.
 *
 * The machine is drawn twice, one copy behind the cartridge and one, cut off at the slot's near
 * edge, in front of it: that is all it takes for the cartridge to go down into the slot.
 */

export const VIEW = "0 0 320 180"

const { width: W, height: H, base: BASE, band: BAND, deck: DW, depth: DEEP } = BODY
const TOP = H + BODY.rise
/** The deck's rim, around its coloured top. */
const RIM = 3.5

/* A flat thing lying on a deck is drawn square-on inside this, and the deck's slant does the rest. */
const SLANT = (-Math.atan(DEPTH.x / DEPTH.y) * 180) / Math.PI

function OnDeck({
  z,
  drop = 0,
  children,
}: Readonly<{ z: number; drop?: number; children: ReactNode }>) {
  const [x, y] = at(0, 0, z)
  return <g transform={`translate(${x} ${y + drop}) skewX(${SLANT})`}>{children}</g>
}

/** How far up the picture a depth on a deck is, for things drawn inside OnDeck. */
const back = (depth: number) => -depth * DEPTH.y

/** A point of the front face: `x` along it, `z` up from the table. */
const f = (x: number, z: number) => at(x, 0, z).join(" ")

/* The depths the deck's edge is drawn through: its ends, and the sweep between, finely. */
const SWEPT = Array.from({ length: 9 }, (_, i) => BODY.step + (BODY.sweep * i) / 8)

/** The deck's surface along a line running back at `x`, from one depth to another. */
function along(x: number, from: number, to: number): [number, number][] {
  const depths = [from, ...SWEPT.filter((depth) => depth > from && depth < to), to]
  return depths.map((depth) => at(x, depth, deckZ(depth)))
}

/* The whole machine's outline: what glows, and the body colour under everything. */
const SHELL = roundedPath(
  [
    at(0, 0, BASE),
    ...along(0, 0, DEEP),
    at(DW, DEEP, TOP),
    at(DW, DEEP, BLOCK.high),
    at(W, DEEP, BLOCK.high),
    at(W, DEEP, BASE),
    at(W, 0, BASE),
  ],
  4
)
const BASE_FRONT = roundedPath(
  [at(4, 0, 0), at(4, 0, BASE + 2), at(W - 4, 0, BASE + 2), at(W - 4, 0, 0)],
  3
)
const BASE_SIDE = roundedPath(
  [at(W - 4, 0, 0), at(W - 4, 0, BASE + 2), at(W - 4, DEEP - 4, BASE + 2), at(W - 4, DEEP - 4, 0)],
  2
)

/* The deck: its rim, and the coloured top inside it, both going up the sweep. */
const DECK = roundedPath([...along(0, 0, DEEP), ...along(DW, 0, DEEP).reverse()], 5)
const DECK_TOP = roundedPath(
  [...along(RIM, RIM, DEEP - RIM), ...along(DW - RIM, RIM, DEEP - RIM).reverse()],
  3.5
)
/* The deck's right edge, standing over the block's low front. */
const DECK_EDGE = roundedPath(
  [...along(DW, 0, BLOCK.step), at(DW, BLOCK.step, BLOCK.low), at(DW, 0, BLOCK.low)],
  1
)
/* Where the sweep starts and ends in the picture, for its shading. */
const SWEEP_FROM = at(0, BODY.step, H)[1]
const SWEEP_TO = at(0, BODY.step + BODY.sweep, TOP)[1]

/* The block down the right side: its low front, the step up, and its top at the back. */
const BLOCK_SIDE = roundedPath(
  [
    at(W, 0, BAND),
    at(W, 0, BLOCK.low),
    at(W, BLOCK.step, BLOCK.low),
    at(W, BLOCK.step, BLOCK.high),
    at(W, DEEP, BLOCK.high),
    at(W, DEEP, BAND),
  ],
  2
)
const BLOCK_TRIM = roundedPath(
  [
    at(W, 6, 13),
    at(W, 6, 22.5),
    at(W, BLOCK.step + 5, 22.5),
    at(W, BLOCK.step + 5, BLOCK.high - 5),
    at(W, DEEP - 6, BLOCK.high - 5),
    at(W, DEEP - 6, 13),
  ],
  1.5
)
const BAND_SIDE = roundedPath(
  [at(W, 0, BASE), at(W, 0, BAND + 0.5), at(W, DEEP, BAND + 0.5), at(W, DEEP, BASE)],
  1
)
const TREAD = roundedPath(
  [
    at(DW, 0, BLOCK.low),
    at(W, 0, BLOCK.low),
    at(W, BLOCK.step, BLOCK.low),
    at(DW, BLOCK.step, BLOCK.low),
  ],
  1.5
)
const RISER = roundedPath(
  [
    at(DW, BLOCK.step, BLOCK.low),
    at(DW, BLOCK.step, BLOCK.high),
    at(W, BLOCK.step, BLOCK.high),
    at(W, BLOCK.step, BLOCK.low),
  ],
  1.5
)
const BLOCK_TOP = roundedPath(
  [
    at(DW, BLOCK.step, BLOCK.high),
    at(W, BLOCK.step, BLOCK.high),
    at(W, DEEP, BLOCK.high),
    at(DW, DEEP, BLOCK.high),
  ],
  1.5
)
/* The channels let into the block's top and its low front. */
const BLOCK_CHANNEL = `M${at(DW + 7, BLOCK.step + 7, BLOCK.high).join(" ")} L${at(DW + 7, DEEP - 7, BLOCK.high).join(" ")} L${at(W - 6, DEEP - 7, BLOCK.high).join(" ")}`
const TREAD_CHANNEL = `M${at(DW + 7, 8, BLOCK.low).join(" ")} L${at(DW + 7, BLOCK.step - 8, BLOCK.low).join(" ")}`

/* The front: the lip, the block's own front beside it, and the dark band under both. */
const FRONT = `M${f(DW, BAND)} L${f(4, BAND)} Q${f(0, BAND)} ${f(0, BAND + 4)} L${f(0, H - 4)} Q${f(0, H)} ${f(4, H)} L${f(DW, H)} Z`
const BLOCK_FRONT = `M${f(DW, BAND)} L${f(DW, BLOCK.low)} L${f(W - 3, BLOCK.low)} Q${f(W, BLOCK.low)} ${f(W, BLOCK.low - 3)} L${f(W, BAND + 3)} Q${f(W, BAND)} ${f(W - 3, BAND)} Z`
/* The deck's rim seen from the front, sweeping down at its right end, where the block starts. */
const FRONT_RIM = `M${f(4, H)} L${f(DW, H)} L${f(DW, H - 15)} Q${f(DW, H - RIM)} ${f(DW - 14, H - RIM)} L${f(0, H - RIM)} Q${f(0, H)} ${f(4, H)} Z`
const BAND_FRONT = roundedPath(
  [at(0, 0, BASE), at(0, 0, BAND + 0.5), at(W, 0, BAND + 0.5), at(W, 0, BASE)],
  1.5
)

/* The slot the cartridge stands in, at the back of the deck: deep, so its far wall shows. */
const SLOT_FROM = CART.left - 2.5
const SLOT_TO = CART.left + CART.width + 2.5
const SLOT_NEAR = CART.at - 2.5
const SLOT_FAR = CART.at + CART.depth + 2.5
const SLOT = roundedPath(
  [
    at(SLOT_FROM, SLOT_NEAR, TOP),
    at(SLOT_TO, SLOT_NEAR, TOP),
    at(SLOT_TO, SLOT_FAR, TOP),
    at(SLOT_FROM, SLOT_FAR, TOP),
  ],
  1.5
)
const SLOT_WALL = roundedPath(
  [
    at(SLOT_FROM, SLOT_FAR, TOP),
    at(SLOT_TO, SLOT_FAR, TOP),
    at(SLOT_TO, SLOT_FAR, TOP - 6),
    at(SLOT_FROM, SLOT_FAR, TOP - 6),
  ],
  1
)
const SLOT_COLLAR = roundedPath(
  [
    at(SLOT_FROM - 3.5, SLOT_NEAR - 3, TOP),
    at(SLOT_TO + 3.5, SLOT_NEAR - 3, TOP),
    at(SLOT_TO + 3.5, SLOT_FAR + 3, TOP),
    at(SLOT_FROM - 3.5, SLOT_FAR + 3, TOP),
  ],
  2.5
)

/*
 * Everything nearer than the cartridge: below the slot's near edge, and below its right edge,
 * which runs back from it. The cartridge only moves straight down, so this is all it can be
 * hidden by.
 */
const NEAR = (() => {
  const right = CART_HUNG.x + CART.width
  return [
    [0, SLOT_Y],
    [right, SLOT_Y],
    [right + CART_BACK.x + 1, SLOT_Y - CART_BACK.y - (CART_BACK.y / CART_BACK.x) * 1],
    [320, SLOT_Y - CART_BACK.y - (CART_BACK.y / CART_BACK.x) * 1],
    [320, 180],
    [0, 180],
  ]
    .map(([x, y]) => `${(x / 3.2).toFixed(3)}% ${(y / 1.8).toFixed(3)}%`)
    .join(", ")
})()

/** The eject key's place in the picture, for the real button laid over it. */
export const EJECT_KEY = { u: 82, depth: 11, rx: 8.5 }
/** The play key's: far enough from the eject key that a thumb on a phone finds one or the other. */
export const PLAY_KEY = { u: 125, depth: 8, rx: 8.5 }
const keyAt = (key: { u: number; depth: number }) => {
  const [x, y] = at(key.u, key.depth, H)
  return { x, y: y - 1.5 }
}
export const EJECT_AT = keyAt(EJECT_KEY)
export const PLAY_AT = keyAt(PLAY_KEY)

/** Where the cartridge's middle is across the picture: what the stage offers stands either side. */
export const CART_MIDDLE = CART_HUNG.x + (CART.width + CART_BACK.x) / 2

const DOTS = [75, 87]
const LINES = [25, 29, 33]

/** A round key standing on the deck: its side, then its top, which is what goes down. */
function Key({
  u,
  depth,
  tone,
  children,
}: Readonly<{ u: number; depth: number; tone: string; children?: ReactNode }>) {
  const ry = EJECT_KEY.rx * DEPTH.y
  return (
    <g className={tone}>
      <OnDeck z={H}>
        <ellipse className={css.keySide} cx={u} cy={back(depth)} rx={EJECT_KEY.rx} ry={ry} />
      </OnDeck>
      <g className={css.keyTop}>
        <OnDeck z={H} drop={-3}>
          <ellipse className={css.keyFace} cx={u} cy={back(depth)} rx={EJECT_KEY.rx} ry={ry} />
          {children}
        </OnDeck>
      </g>
    </g>
  )
}

/* The eject sign on the pink key: an arrowhead over a bar, lying on the key's top. */
function EjectSign() {
  const { u, depth } = EJECT_KEY
  const y = back(depth)
  return (
    <>
      <path
        className={css.sign}
        d={`M${u - 3.4} ${y + 0.3} L${u} ${y - 2.5} L${u + 3.4} ${y + 0.3} Z`}
      />
      <path className={css.signBar} d={`M${u - 3.2} ${y + 2} H${u + 3.2}`} />
    </>
  )
}

function Machine({ readout, part }: Readonly<{ readout: string; part: "back" | "front" }>) {
  const [frontX, deckY] = at(0, 0, H)
  const lipY = BODY.bottom - (BAND + (H - RIM - BAND) / 2)
  const sweep = `jbx-sweep-${part}`
  return (
    <g className={css.art}>
      <defs>
        <linearGradient
          id={sweep}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1={SWEEP_FROM}
          x2="0"
          y2={SWEEP_TO}
        >
          <stop className={css.sweepFoot} offset="0" />
          <stop className={css.sweepDip} offset="0.3" />
          <stop className={css.sweepCrest} offset="1" />
        </linearGradient>
      </defs>
      <path className={css.baseSide} d={BASE_SIDE} />
      <path className={css.base} d={BASE_FRONT} />

      <path className={css.shell} d={SHELL} />
      <path className={css.band} d={BAND_SIDE} />
      <path className={css.blockSide} d={BLOCK_SIDE} />
      <path className={css.blockTrim} d={BLOCK_TRIM} />

      <path className={css.rim} d={DECK} />
      <path className={css.deck} d={DECK_TOP} fill={`url(#${sweep})`} />
      <path className={css.collar} d={SLOT_COLLAR} />
      <path className={css.slot} d={SLOT} />
      <path className={css.slotWall} d={SLOT_WALL} />

      <path className={css.rimSide} d={DECK_EDGE} />
      <path className={css.tread} d={TREAD} />
      <path className={css.channel} d={TREAD_CHANNEL} />
      <path className={css.riser} d={RISER} />
      <path className={css.blockTop} d={BLOCK_TOP} />
      <path className={css.channel} d={BLOCK_CHANNEL} />

      <OnDeck z={H}>
        <rect className={css.panel} x="42" y={back(41)} width="96" height={-back(20.5)} rx="3.2" />
        <rect
          className={css.recess}
          x="47.5"
          y={back(39)}
          width="44"
          height={-back(15.5)}
          rx="2.4"
        />
        <rect
          className={css.window}
          x="49.5"
          y={back(37.6)}
          width="40"
          height={-back(12.7)}
          rx="1.6"
        />
        <text className={css.word} x="52.5" y={back(27.4)}>
          {readout}
        </text>
        {LINES.map((depth, i) => (
          <path key={depth} className={css.groove} d={`M${103 + i * 2.5} ${back(depth)} h12`} />
        ))}
        <path className={css.groove} d={`M117 ${back(37.5)} H132 V${back(28.5)}`} />
      </OnDeck>

      {/* the d-pad: its shade on the deck, then the cross itself, standing a little proud */}
      <OnDeck z={H}>
        <path className={css.padSide} d={PAD} />
      </OnDeck>
      <OnDeck z={H} drop={-2}>
        <path className={css.pad} d={PAD} />
      </OnDeck>

      <Key u={EJECT_KEY.u} depth={EJECT_KEY.depth} tone={css.eject}>
        <EjectSign />
      </Key>
      <Key u={PLAY_KEY.u} depth={PLAY_KEY.depth} tone={css.go}>
        <path
          className={css.sign}
          d={`M${PLAY_KEY.u - 2.4} ${back(PLAY_KEY.depth) - 2.4} L${PLAY_KEY.u + 3.6} ${back(PLAY_KEY.depth)} L${PLAY_KEY.u - 2.4} ${back(PLAY_KEY.depth) + 2.4} Z`}
        />
      </Key>

      <path className={css.front} d={FRONT} />
      <path className={css.blockFront} d={BLOCK_FRONT} />
      <path className={css.rim} d={FRONT_RIM} />
      <path className={css.band} d={BAND_FRONT} />
      <path
        className={css.groove}
        d={`M${frontX + DW + 6} ${BODY.bottom - 15} h10 M${frontX + DW + 6} ${BODY.bottom - 19} h10`}
      />

      <rect className={css.light} x={frontX + 9} y={lipY - 5.2} width="35" height="10.4" rx="5" />
      <rect className={css.led} x={frontX + 13.5} y={lipY - 1.6} width="12" height="3.2" rx="1.6" />
      <rect className={css.led} x={frontX + 27.5} y={lipY - 1.6} width="12" height="3.2" rx="1.6" />
      <rect
        className={`${css.dot} ${css.dotPink}`}
        x={frontX + 53}
        y={lipY - 2.7}
        width="12"
        height="5.4"
        rx="2.7"
      />
      {DOTS.map((x, i) => (
        <circle
          key={x}
          className={`${css.dot} ${[css.dotPurple, css.dotBlue][i]}`}
          style={{ animationDelay: `${(i + 1) * 160}ms` }}
          cx={frontX + x}
          cy={lipY}
          r="3"
        />
      ))}
      {/* the light the deck's edge catches, along the top of the lip */}
      <path className={css.shine} d={`M${frontX + 6} ${deckY + 1.5} H${frontX + DW - 6}`} />
    </g>
  )
}

/* The cross, as it lies on the deck: arms of equal length, the far and near ones foreshortened. */
const PAD = (() => {
  const arm = 10.5
  const half = 3.5
  const cx = 22
  const cy = back(25)
  const y = (n: number) => cy + n * DEPTH.y
  return roundedPath(
    [
      [cx - half, y(-arm)],
      [cx + half, y(-arm)],
      [cx + half, y(-half)],
      [cx + arm, y(-half)],
      [cx + arm, y(half)],
      [cx + half, y(half)],
      [cx + half, y(arm)],
      [cx - half, y(arm)],
      [cx - half, y(half)],
      [cx - arm, y(half)],
      [cx - arm, y(-half)],
      [cx - half, y(-half)],
    ],
    1.2
  )
})()

/** Everything behind the cartridge: the light on the table and the whole machine. */
export function ConsoleBack({ readout }: Readonly<{ readout: string }>) {
  return (
    <svg className={css.layer} viewBox={VIEW} aria-hidden="true">
      <defs>
        <radialGradient id="jbx-pool">
          <stop className={css.poolIn} offset="0" />
          <stop className={css.poolOut} offset="1" />
        </radialGradient>
      </defs>
      <ellipse cx="150" cy="170" rx="132" ry="12" fill="url(#jbx-pool)" />
      {/* a wide soft line and a narrower one around the outline stand in for a glow */}
      <path className={css.haloWide} d={SHELL} />
      <path className={css.halo} d={SHELL} />
      <Machine readout={readout} part="back" />
    </svg>
  )
}

/** The near part of the machine again, over the cartridge's foot. */
export function ConsoleFront({ readout }: Readonly<{ readout: string }>) {
  return (
    <svg
      className={css.layer}
      viewBox={VIEW}
      aria-hidden="true"
      // On the whole layer, not on its shapes one by one: a clip inside the picture leaves
      // a hairline along its edge, where each shape is thinned in turn.
      style={{ clipPath: `polygon(${NEAR})`, isolation: "isolate", willChange: "transform" }}
    >
      <Machine readout={readout} part="front" />
    </svg>
  )
}

/*
 * The cartridge, as in the picture: a face with well-rounded shoulders, and its thickness seen
 * as a vented top and a right side, which follow the shoulders round.
 */
const CW = CART.width
const CH = CART.height
const SHOULDER = 8
const FOOT = 3
const { x: BX, y: BY } = CART_BACK
const n2 = (n: number) => Math.round(n * 100) / 100
const FACE = `M0 ${SHOULDER} A${SHOULDER} ${SHOULDER} 0 0 1 ${SHOULDER} 0 H${CW - SHOULDER} A${SHOULDER} ${SHOULDER} 0 0 1 ${CW} ${SHOULDER} V${CH - FOOT} Q${CW} ${CH} ${CW - FOOT} ${CH} H${FOOT} Q0 ${CH} 0 ${CH - FOOT} Z`
/* Where the left shoulder's curve runs along the line of sight, so the top starts there, */
const BACK_LENGTH = Math.hypot(BX, BY)
const LEFT_X = n2(SHOULDER - (SHOULDER * BY) / BACK_LENGTH)
const LEFT_Y = n2(SHOULDER - (SHOULDER * BX) / BACK_LENGTH)
/* and the middle of the right shoulder, where the top turns into the side. */
const TURN_X = n2(CW - SHOULDER + SHOULDER * Math.SQRT1_2)
const TURN_Y = n2(SHOULDER - SHOULDER * Math.SQRT1_2)
const CART_TOP = `M${LEFT_X} ${LEFT_Y} L${n2(LEFT_X + BX)} ${n2(LEFT_Y - BY)} A${SHOULDER} ${SHOULDER} 0 0 1 ${n2(SHOULDER + BX)} ${n2(-BY)} H${n2(CW - SHOULDER + BX)} A${SHOULDER} ${SHOULDER} 0 0 1 ${n2(TURN_X + BX)} ${n2(TURN_Y - BY)} L${TURN_X} ${TURN_Y} Z`
const CART_SIDE = `M${TURN_X} ${TURN_Y} L${n2(TURN_X + BX)} ${n2(TURN_Y - BY)} A${SHOULDER} ${SHOULDER} 0 0 1 ${n2(CW + BX)} ${n2(SHOULDER - BY)} V${n2(CH - BY - 1.5)} L${CW} ${CH - 1.5} Z`
const VENTS = Array.from({ length: 11 }, (_, i) => {
  const x = 10 + i * 4.3
  return `M${n2(x + BX * 0.25)} ${n2(-BY * 0.25)} L${n2(x + BX * 0.75)} ${n2(-BY * 0.75)}`
})

/* The label: a ring in the pack's accent, as the picture's cartridge has, and the window in it. */
const RING = { x: 4, y: 4.5, width: CW - 8, height: 52 }
const LABEL = { x: 7, y: 7.5, width: CW - 14, height: 46 }
const STRIP = 5.5
const FOOT_BAND = 10
const TITLE_X = LABEL.x + (LABEL.width - LABEL_TITLE.width) / 2
const TITLE_Y = LABEL.y + STRIP + 0.25

/* What lies over a cover picture: a light catching its top left corner, and a line inside its edge. */
const SHEEN = `M${LABEL.x} ${LABEL.y} H${LABEL.x + 30} L${LABEL.x} ${LABEL.y + 27} Z`
const GLINT = `M${LABEL.x + 34} ${LABEL.y} H${LABEL.x + 38.5} L${LABEL.x} ${LABEL.y + 34.5} V${LABEL.y + 30.5} Z`
const INNER = 0.95

/**
 * The picked pack as a cartridge with a vented top. Its label is the pack's cover picture when
 * there is one (cart-cover.ts), set into the cartridge as a printed sticker is: clipped to the
 * label's corners, under the label's outline, with a line inside its edge and a flat sheen, and
 * the cartridge's plastic and ring in the cover's colours. A pack with no picture, or whose
 * picture does not load, has the label drawn here in the pack's own colours. Sized by its
 * parent, which has CART_ASPECT.
 */
export function CartArt({ look }: Readonly<{ look: BoxLook }>) {
  const { palette, cover } = look
  const picture = CART_LABEL === "cover" ? cover.art : null
  const shown = labelShown(cover, useCoverPicture(picture))
  // A picture that came while the cartridge was already up is faded in, not switched on.
  const waited = useRef(false)
  if (shown === "blank") waited.current = true
  const style = {
    "--bg": palette.bg,
    "--ink": palette.ink,
    "--accent": palette.accent,
    "--shade": palette.shade,
    "--foot": look.foot,
    "--badge-bg": look.badgeBg,
    "--badge-ink": look.badgeInk,
    ...(shown !== "drawn" && cover.shell && cover.ring
      ? { "--shell": cover.shell, "--ring": cover.ring }
      : null),
  } as CSSProperties
  const clip = `jbx-label-${look.main.length}-${look.badge}`
  return (
    <svg
      className={css.cartArt}
      viewBox={`${CART_VIEW.x} ${CART_VIEW.y} ${CART_VIEW.width} ${CART_VIEW.height}`}
      style={style}
      data-label={shown}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clip}>
          <rect x={LABEL.x} y={LABEL.y} width={LABEL.width} height={LABEL.height} rx="3" />
        </clipPath>
      </defs>
      <g className={css.art}>
        <path className={css.cartSide} d={CART_SIDE} />
        <path className={css.cartTop} d={CART_TOP} />
        {VENTS.map((d) => (
          <path key={d} className={css.vent} d={d} />
        ))}
        <path className={css.cartShell} d={FACE} />
        {/* the grip under the label, which the slot takes */}
        <path className={css.grip} d={`M12 ${CH - 13} H${CW - 12}`} />
        <path className={css.grip} d={`M12 ${CH - 9} H${CW - 12}`} />
        <path className={css.grip} d={`M12 ${CH - 5} H${CW - 12}`} />
        <rect
          className={css.ring}
          x={RING.x}
          y={RING.y}
          width={RING.width}
          height={RING.height}
          rx="5.5"
        />

        <g clipPath={`url(#${clip})`}>
          {shown === "drawn" && <DrawnLabel look={look} />}
          {shown !== "drawn" && (
            <rect
              className={css.labelBlank}
              x={LABEL.x}
              y={LABEL.y}
              width={LABEL.width}
              height={LABEL.height}
            />
          )}
          {shown === "picture" && picture && (
            <g className={waited.current ? css.pictureLate : undefined}>
              <image
                href={picture}
                x={LABEL.x}
                y={LABEL.y}
                width={LABEL.width}
                height={LABEL.height}
                preserveAspectRatio="xMidYMid slice"
                // A picture that will not draw after all gives way to the drawn label.
                onError={() => coverFailed(picture)}
              />
              <rect
                className={css.pictureFoot}
                x={LABEL.x}
                y={LABEL.y + LABEL.height - 4.5}
                width={LABEL.width}
                height="4.5"
              />
              <path className={css.pictureSheen} d={SHEEN} />
              <path className={css.pictureSheen} d={GLINT} />
              <rect
                className={css.pictureInner}
                x={LABEL.x + INNER}
                y={LABEL.y + INNER}
                width={LABEL.width - INNER * 2}
                height={LABEL.height - INNER * 2}
                rx={3 - INNER}
              />
            </g>
          )}
        </g>
        <rect
          className={css.labelEdge}
          x={LABEL.x}
          y={LABEL.y}
          width={LABEL.width}
          height={LABEL.height}
          rx="3"
        />
      </g>
    </svg>
  )
}

/* The label drawn in code: the pack's colours, a backdrop and lettering of its own, its number. */
function DrawnLabel({ look }: Readonly<{ look: BoxLook }>) {
  const { cover } = look
  const lines = cartLabel(look)
  const tall = lines.length > 0 ? lines[lines.length - 1].y : 0
  const set = numeralSet(look.numeral, lines.length, tall)
  const middle = TITLE_X + LABEL_TITLE.width / 2
  const centre = TITLE_Y + LABEL_TITLE.height / 2
  // Beside the number the title is set small from the top left corner; otherwise about its top.
  const origin = set.beside ? `${TITLE_X} ${TITLE_Y}` : `${middle} ${TITLE_Y}`
  const shrink =
    set.titleScale < 1
      ? `translate(${origin}) scale(${set.titleScale}) translate(${set.beside ? -TITLE_X : -middle} ${-TITLE_Y})`
      : ""
  const turn = `rotate(${cover.tilt} ${middle} ${centre}) ${shrink} skewX(${cover.slant})`
  // A slanted line is pushed along by its own height: pull it back to where it stood.
  const unslant = (y: number) => -y * Math.tan((cover.slant * Math.PI) / 180)
  const footY = LABEL.y + LABEL.height - FOOT_BAND
  return (
    <>
      <rect
        className={css.label}
        x={LABEL.x}
        y={LABEL.y}
        width={LABEL.width}
        height={LABEL.height}
      />
      <g transform={`translate(${LABEL.x} ${LABEL.y})`}>
        <BackdropArt kind={cover.backdrop} />
      </g>
      <rect
        className={css.labelStrip}
        data-strip={look.strip}
        x={LABEL.x}
        y={LABEL.y}
        width={LABEL.width}
        height={STRIP}
      />
      <rect
        className={css.labelFoot}
        x={LABEL.x}
        y={footY}
        width={LABEL.width}
        height={FOOT_BAND}
      />
      <circle
        className={css.stripMark}
        data-strip={look.strip}
        cx={LABEL.x + 6}
        cy={LABEL.y + 2.75}
        r="1.1"
      />
      <path
        className={css.stripMark}
        data-strip={look.strip}
        d={`M${LABEL.x + 9.5} ${LABEL.y + 2.75} H${LABEL.x + 15}`}
      />
      <g transform={turn}>
        {lines.map((line, i) => {
          const y = TITLE_Y + line.y
          const x = (set.beside ? TITLE_X + LABEL_TITLE.width * 0.5 : middle) + unslant(y)
          const wobble =
            cover.lettering === "wobble" ? `rotate(${i % 2 ? 3 : -4} ${middle} ${y})` : undefined
          if (line.small) {
            return (
              <text key={line.text} className={css.subtitle} x={x} y={y} fontSize={line.size}>
                {line.text}
              </text>
            )
          }
          return (
            <g key={line.text} transform={wobble}>
              {cover.lettering !== "outline" &&
                (cover.lettering === "extrude" ? [0.14, 0.07] : [0.06]).map((off) => (
                  <text
                    key={off}
                    className={css.titleShade}
                    x={x + line.size * off}
                    y={y + line.size * off}
                    fontSize={line.size}
                  >
                    {line.text}
                  </text>
                ))}
              <text
                className={cover.lettering === "outline" ? css.titleOutlined : css.title}
                x={x}
                y={y}
                fontSize={line.size}
              >
                {line.text}
              </text>
            </g>
          )
        })}
      </g>
      <rect className={css.pill} x={LABEL.x + 4} y={footY + 3} width="17" height="4.2" rx="2.1" />
      <rect
        className={css.pillSmall}
        x={LABEL.x + 23}
        y={footY + 3}
        width="7"
        height="4.2"
        rx="2.1"
      />
      {set.size > 0 ? (
        <text
          className={css.numeral}
          x={LABEL.x + LABEL.width - 2.5}
          y={footY + 5}
          fontSize={set.size}
          transform={`rotate(${-cover.tilt * 0.6} ${LABEL.x + LABEL.width - 10} ${footY - 4})`}
        >
          {look.numeral}
        </text>
      ) : (
        <>
          <circle className={css.badge} cx={LABEL.x + LABEL.width - 8} cy={footY + 3.6} r="5.8" />
          <text
            className={css.badgeText}
            x={LABEL.x + LABEL.width - 8}
            y={footY + 6.2}
            fontSize={look.badge.length > 1 ? 6 : 7.6}
          >
            {look.badge}
          </text>
        </>
      )}
    </>
  )
}

/* Points round a centre, for the backdrops that fan out. */
const fan = (cx: number, cy: number, r: number, turn: number) =>
  `${n2(cx + r * Math.cos(turn))} ${n2(cy + r * Math.sin(turn))}`

/*
 * What is drawn behind a label's title, in the label's own 48 x 46: light enough, in the pack's
 * shade and accent, to leave the title the loudest thing on it.
 */
function BackdropArt({ kind }: Readonly<{ kind: Backdrop }>) {
  switch (kind) {
    case "rays":
      return (
        <g className={css.backShade}>
          {Array.from({ length: 9 }, (_, i) => {
            const a = (i * Math.PI * 2) / 9
            return (
              <path key={a} d={`M24 24 L${fan(24, 24, 60, a)} L${fan(24, 24, 60, a + 0.35)} Z`} />
            )
          })}
        </g>
      )
    case "halftone":
      return (
        <g className={css.backAccent}>
          {Array.from({ length: 42 }, (_, i) => {
            const col = i % 7
            const row = Math.floor(i / 7)
            return (
              <circle
                key={`${col}-${row}`}
                cx={4 + col * 7 + (row % 2) * 3.5}
                cy={8 + row * 6.4}
                r={n2(0.5 + (col + row) * 0.22)}
              />
            )
          })}
        </g>
      )
    case "split":
      return <path className={css.backShade} d="M0 46 L48 10 V46 Z" />
    case "zigzag":
      return (
        <g className={css.backLine}>
          {[12, 24, 36].map((y) => (
            <path
              key={y}
              d={`M-2 ${y} l6.5 -6 l6.5 6 l6.5 -6 l6.5 6 l6.5 -6 l6.5 6 l6.5 -6 l6.5 6`}
            />
          ))}
        </g>
      )
    case "stars":
      return (
        <g className={css.backAccent}>
          {[
            [8, 12, 5],
            [40, 9, 4],
            [30, 24, 7],
            [6, 31, 4],
            [43, 30, 3],
          ].map(([x, y, r]) => (
            <path
              key={`${x}-${y}`}
              d={`M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z`}
            />
          ))}
        </g>
      )
    case "drips":
      return (
        <path
          className={css.backShade}
          d="M0 0 H48 V12 q-3 8 -6 0 q-3 -5 -6 0 q-3 14 -7 0 q-3 -5 -6 0 q-3 9 -6 0 q-3 -5 -6 0 q-3 12 -6 0 q-2.5 -4 -5 0 Z"
        />
      )
    case "blobs":
      return (
        <g className={css.backAccent}>
          <circle cx="6" cy="30" r="11" />
          <circle cx="42" cy="10" r="9" />
          <circle cx="36" cy="38" r="5" />
        </g>
      )
    case "waves":
      return (
        <g className={css.backLine}>
          {[11, 20, 29, 38].map((y) => (
            <path key={y} d={`M-2 ${y} q6 -6 12 0 t12 0 t12 0 t12 0 t12 0`} />
          ))}
        </g>
      )
    case "confetti":
      return (
        <g className={css.backAccent}>
          {Array.from({ length: 16 }, (_, i) => {
            const x = (i * 17) % 46
            const y = 7 + ((i * 11) % 30)
            return (
              <rect
                key={`${x}-${y}`}
                x={x}
                y={y}
                width="4"
                height="1.8"
                rx="0.5"
                transform={`rotate(${(i * 47) % 180} ${x + 2} ${y + 1})`}
              />
            )
          })}
        </g>
      )
    case "grid":
      return (
        <g className={css.backLine}>
          {[-30, -12, 0, 12, 24, 36, 48, 60, 78].map((x) => (
            <path key={x} d={`M24 14 L${x} 46`} />
          ))}
          {[20, 25, 31, 38].map((y) => (
            <path key={y} d={`M0 ${y} H48`} />
          ))}
        </g>
      )
    case "squiggle":
      return (
        <g className={css.backLine}>
          <path d="M2 12 c4 -8 8 8 12 0 s8 8 12 0 s8 8 12 0 s6 6 9 0" />
          <path d="M-2 32 c4 -8 8 8 12 0 s8 8 12 0 s8 8 12 0 s8 8 12 0" />
        </g>
      )
    case "rings":
      return (
        <g className={css.backLine}>
          {[7, 15, 23, 31].map((r) => (
            <circle key={r} cx="38" cy="30" r={r} />
          ))}
        </g>
      )
    case "popper":
      return (
        <>
          <g className={css.backShade}>
            {Array.from({ length: 5 }, (_, i) => {
              const a = -0.15 - i * 0.33
              return (
                <path key={a} d={`M0 40 L${fan(0, 40, 70, a)} L${fan(0, 40, 70, a - 0.14)} Z`} />
              )
            })}
          </g>
          <g className={css.backAccent}>
            {Array.from({ length: 9 }, (_, i) => (
              <circle
                key={`${(i * 13) % 36}-${(i * 7) % 24}`}
                cx={10 + ((i * 13) % 36)}
                cy={8 + ((i * 7) % 24)}
                r={i % 3 ? 1 : 1.6}
              />
            ))}
          </g>
        </>
      )
    case "tape":
      return (
        <g className={css.backShade}>
          {[-14, -2, 10, 22, 34, 46].map((x) => (
            <path key={x} d={`M${x} 13 l6 0 l-8 8 l-6 0 Z M${x + 4} 36 l6 0 l8 -8 l-6 0 Z`} />
          ))}
        </g>
      )
    case "bars":
      return (
        <g className={css.backAccent}>
          {[14, 24, 9, 19, 28, 12].map((height, i) => (
            <rect
              key={`${i}-${height}`}
              x={3 + i * 7.4}
              y={38 - height}
              width="5.2"
              height={height}
              rx="1"
            />
          ))}
        </g>
      )
    case "bubble":
      return (
        <path
          className={css.backAccent}
          d="M6 9 H42 Q46 9 46 13 V28 Q46 32 42 32 H20 L11 39 L13 32 H6 Q2 32 2 28 V13 Q2 9 6 9 Z"
        />
      )
    case "globe":
      return (
        <g className={css.backLine}>
          <circle cx="24" cy="21" r="15" />
          <ellipse cx="24" cy="21" rx="6.5" ry="15" />
          <path d="M9 21 H39 M11.5 13 H36.5 M11.5 29 H36.5" />
        </g>
      )
    case "eyes":
      return (
        <>
          <g className={css.backAccent}>
            <circle cx="8" cy="33" r="10" />
            <circle cx="43" cy="12" r="8" />
          </g>
          <circle className={css.backWhite} cx="33" cy="30" r="4.2" />
          <circle className={css.backWhite} cx="42" cy="31" r="3.4" />
          <circle className={css.backInk} cx="34" cy="31" r="1.8" />
          <circle className={css.backInk} cx="42.6" cy="32" r="1.5" />
        </>
      )
    case "pencil":
      return (
        <>
          <g className={css.backLine}>
            <path d="M3 30 c3 -5 5 4 8 -1 s5 4 8 -1 s5 4 8 -1 s5 4 8 -1 s5 4 8 -1" />
            <path d="M5 11 q4 -4 7 0 t7 0" />
          </g>
          <path className={css.backAccent} d="M33 14 L44 7 L46 10 L35 17 L31 18 Z" />
        </>
      )
  }
}
