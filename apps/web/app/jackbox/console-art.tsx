import type { CSSProperties, ReactNode } from "react"
import type { BoxLook } from "./bookcase-layout"
import css from "./console.module.css"
import {
  at,
  BODY,
  CART,
  CART_BACK,
  CART_HUNG,
  CART_VIEW,
  cartLabel,
  DEPTH,
  LABEL_TITLE,
  roundedPath,
  SLOT_Y,
} from "./console-draw"

/*
 * The console and its cartridge, drawn: flat colours inside one dark outline, chunky rounded
 * shapes, after the picture Martin gave as the style to follow. The colours are the scene's
 * (console.module.css); the cartridge's are the picked pack's own.
 *
 * The machine is drawn twice, one copy behind the cartridge and one, cut off at the slot's near
 * edge, in front of it: that is all it takes for the cartridge to go down into the slot.
 */

export const VIEW = "0 0 320 180"

const { width: W, height: H, base: BASE, step: STEP, rise: RISE, depth: DEEP } = BODY
const TOP = H + RISE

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

const SHELL = roundedPath(
  [
    at(0, 0, BASE),
    at(0, 0, H),
    at(0, STEP, H),
    at(0, STEP, TOP),
    at(0, DEEP, TOP),
    at(W, DEEP, TOP),
    at(W, DEEP, BASE),
    at(W, 0, BASE),
  ],
  5
)
const SIDE = roundedPath(
  [
    at(W, 0, BASE),
    at(W, 0, H),
    at(W, STEP, H),
    at(W, STEP, TOP),
    at(W, DEEP, TOP),
    at(W, DEEP, BASE),
  ],
  2.5
)
/* The lighter panel let into the side, which follows its step. */
const SIDE_TRIM = roundedPath(
  [
    at(W, 8, 15),
    at(W, 8, 27),
    at(W, STEP - 3, 27),
    at(W, STEP + 3, 33),
    at(W, DEEP - 7, 33),
    at(W, DEEP - 7, 15),
  ],
  2
)
const LOWER_DECK = roundedPath([at(0, 0, H), at(W, 0, H), at(W, STEP, H), at(0, STEP, H)], 3)
const UPPER_DECK = roundedPath(
  [at(0, STEP, TOP), at(W, STEP, TOP), at(W, DEEP, TOP), at(0, DEEP, TOP)],
  3
)
const BASE_FRONT = roundedPath(
  [at(3, 0, 0), at(3, 0, BASE + 3), at(W - 3, 0, BASE + 3), at(W - 3, 0, 0)],
  3
)
const BASE_SIDE = roundedPath(
  [at(W - 3, 0, 0), at(W - 3, 0, BASE + 3), at(W - 3, DEEP - 3, BASE + 3), at(W - 3, DEEP - 3, 0)],
  2
)

/* Where the cartridge stands on the upper deck, along the machine's front. */
const SLOT_FROM = CART_HUNG.x - BODY.left - CART.at * DEPTH.x
const SLOT = roundedPath(
  [
    at(SLOT_FROM - 2.5, CART.at - 2.5, TOP),
    at(SLOT_FROM + CART.width + 2.5, CART.at - 2.5, TOP),
    at(SLOT_FROM + CART.width + 2.5, CART.at + CART.depth + 2.5, TOP),
    at(SLOT_FROM - 2.5, CART.at + CART.depth + 2.5, TOP),
  ],
  1.5
)
const SLOT_COLLAR = roundedPath(
  [
    at(SLOT_FROM - 7, CART.at - 6, TOP),
    at(SLOT_FROM + CART.width + 7, CART.at - 6, TOP),
    at(SLOT_FROM + CART.width + 7, CART.at + CART.depth + 6, TOP),
    at(SLOT_FROM - 7, CART.at + CART.depth + 6, TOP),
  ],
  3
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
export const EJECT_KEY = { u: 106, depth: 13, rx: 8.5 }
export const EJECT_AT = (() => {
  const [x, y] = at(EJECT_KEY.u, EJECT_KEY.depth, H)
  return { x, y: y - 1.5 }
})()

const DOTS = [56, 68, 80]
const LINES = [14.5, 18, 21.5]

/** A round key standing on the lower deck: its side, then its top, which is what goes down. */
function Key({ u, depth, tone }: Readonly<{ u: number; depth: number; tone: string }>) {
  const ry = EJECT_KEY.rx * DEPTH.y
  return (
    <g className={tone}>
      <OnDeck z={H}>
        <ellipse className={css.keySide} cx={u} cy={back(depth)} rx={EJECT_KEY.rx} ry={ry} />
      </OnDeck>
      <g className={css.keyTop}>
        <OnDeck z={H} drop={-3}>
          <ellipse className={css.keyFace} cx={u} cy={back(depth)} rx={EJECT_KEY.rx} ry={ry} />
          <ellipse
            className={css.glint}
            cx={u - 1.5}
            cy={back(depth) - 1.2}
            rx={EJECT_KEY.rx * 0.5}
            ry={ry * 0.4}
          />
        </OnDeck>
      </g>
    </g>
  )
}

function Machine({ readout }: Readonly<{ readout: string }>) {
  const [frontX, frontTop] = at(0, 0, H)
  const [, bandTop] = at(0, 0, BASE + 4)
  const [, riserTop] = at(0, STEP, TOP)
  const [riserX, riserY] = at(0, STEP, H)
  return (
    <g className={css.art}>
      <path className={css.baseSide} d={BASE_SIDE} />
      <path className={css.base} d={BASE_FRONT} />

      <path className={css.shell} d={SHELL} />
      <path className={css.side} d={SIDE} />
      <path className={css.sideTrim} d={SIDE_TRIM} />

      <path className={css.upper} d={UPPER_DECK} />
      <path className={css.collar} d={SLOT_COLLAR} />
      <path className={css.slot} d={SLOT} />
      <rect
        className={css.riser}
        x={riserX}
        y={riserTop}
        width={W}
        height={riserY - riserTop}
        rx="2"
      />

      <path className={css.deck} d={LOWER_DECK} />
      <OnDeck z={H}>
        <rect className={css.panel} x="36" y={back(42)} width="108" height={-back(36)} rx="4" />
        <rect className={css.window} x="44" y={back(38)} width="50" height={-back(19)} rx="2.5" />
        <text className={css.word} x="48" y={back(23.5)}>
          {readout}
        </text>
        {LINES.map((depth) => (
          <path key={depth} className={css.groove} d={`M104 ${back(depth + 12)} H122`} />
        ))}
      </OnDeck>

      {/* the d-pad: its shade on the deck, then the cross itself, standing a little proud */}
      <OnDeck z={H}>
        <path className={css.padSide} d={PAD} />
      </OnDeck>
      <OnDeck z={H} drop={-2}>
        <path className={css.pad} d={PAD} />
        <ellipse className={css.padDimple} cx="19" cy={back(23)} rx="2.2" ry={2.2 * DEPTH.y} />
      </OnDeck>

      <Key u={EJECT_KEY.u} depth={EJECT_KEY.depth} tone={css.eject} />
      <Key u={131} depth={9} tone={css.go} />

      <path
        className={css.front}
        d={roundedPath(
          [
            [frontX, frontTop],
            [frontX + W, frontTop],
            [frontX + W, bandTop],
            [frontX, bandTop],
          ],
          3
        )}
      />
      <path className={css.lip} d={`M${frontX + 4} ${frontTop + 3.4} H${frontX + W - 4}`} />
      <path
        className={css.band}
        d={roundedPath(
          [
            [frontX, bandTop],
            [frontX + W, bandTop],
            [frontX + W, bandTop + 4],
            [frontX, bandTop + 4],
          ],
          1.5
        )}
      />

      <rect className={css.light} x={frontX + 10} y={frontTop + 8} width="32" height="9.5" rx="4" />
      <rect
        className={css.led}
        x={frontX + 14}
        y={frontTop + 11.2}
        width="11"
        height="3.1"
        rx="1.5"
      />
      <rect
        className={css.led}
        x={frontX + 27}
        y={frontTop + 11.2}
        width="11"
        height="3.1"
        rx="1.5"
      />
      {DOTS.map((x, i) => (
        <circle
          key={x}
          className={`${css.dot} ${[css.dotRed, css.dotGreen, css.dotBlue][i]}`}
          style={{ animationDelay: `${i * 160}ms` }}
          cx={frontX + x}
          cy={frontTop + 12.8}
          r="3.1"
        />
      ))}
    </g>
  )
}

/* The cross, as it lies on the deck: arms of equal length, the far and near ones foreshortened. */
const PAD = (() => {
  const arm = 11
  const half = 3.6
  const cx = 19
  const cy = back(23)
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

/** Everything behind the cartridge: the shadow on the table and the whole machine. */
export function ConsoleBack({ readout }: Readonly<{ readout: string }>) {
  return (
    <svg className={css.layer} viewBox={VIEW} aria-hidden="true">
      <ellipse className={css.shadow} cx="158" cy="172.5" rx="104" ry="6" />
      <Machine readout={readout} />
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
      <Machine readout={readout} />
    </svg>
  )
}

const FACE = roundedPath(
  [
    [0, 0],
    [CART.width, 0],
    [CART.width, CART.height],
    [0, CART.height],
  ],
  4
)
const CART_TOP = roundedPath(
  [
    [0, 0],
    [CART.width, 0],
    [CART.width + CART_BACK.x, -CART_BACK.y],
    [CART_BACK.x, -CART_BACK.y],
  ],
  2
)
const CART_SIDE = roundedPath(
  [
    [CART.width, 0],
    [CART.width + CART_BACK.x, -CART_BACK.y],
    [CART.width + CART_BACK.x, CART.height - CART_BACK.y],
    [CART.width, CART.height],
  ],
  2
)
const VENTS = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
  const x = 9 + i * 5.4
  return `M${x + CART_BACK.x * 0.24} ${-CART_BACK.y * 0.24} L${x + CART_BACK.x * 0.76} ${-CART_BACK.y * 0.76}`
})

const LABEL = { x: 5, y: 5.5, width: CART.width - 10, height: 51 }
const TITLE_X = LABEL.x + (LABEL.width - LABEL_TITLE.width) / 2
const TITLE_Y = LABEL.y + 7.5

/**
 * The picked pack as a cartridge: the box's own colour, title, badge and foot, on the label of
 * a cartridge with a vented top. Sized by its parent, which has CART_ASPECT.
 */
export function CartArt({ look }: Readonly<{ look: BoxLook }>) {
  const { palette } = look
  const style = {
    "--bg": palette.bg,
    "--ink": palette.ink,
    "--accent": palette.accent,
    "--shade": palette.shade,
    "--foot": look.foot,
    "--badge-bg": look.badgeBg,
    "--badge-ink": look.badgeInk,
  } as CSSProperties
  const lines = cartLabel(look)
  const clip = `jbx-label-${look.main.length}-${look.badge}`
  const middle = TITLE_X + LABEL_TITLE.width / 2
  return (
    <svg
      className={css.cartArt}
      viewBox={`${CART_VIEW.x} ${CART_VIEW.y} ${CART_VIEW.width} ${CART_VIEW.height}`}
      style={style}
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
        <path className={css.grip} d={`M12 ${CART.height - 9} H${CART.width - 12}`} />
        <path className={css.grip} d={`M12 ${CART.height - 5} H${CART.width - 12}`} />

        <g clipPath={`url(#${clip})`}>
          <rect
            className={css.label}
            x={LABEL.x}
            y={LABEL.y}
            width={LABEL.width}
            height={LABEL.height}
          />
          <rect
            className={css.labelStrip}
            data-strip={look.strip}
            x={LABEL.x}
            y={LABEL.y}
            width={LABEL.width}
            height="6"
          />
          <rect
            className={css.labelFoot}
            x={LABEL.x}
            y={LABEL.y + LABEL.height - 11.5}
            width={LABEL.width}
            height="11.5"
          />
        </g>
        <circle
          className={css.stripMark}
          data-strip={look.strip}
          cx={LABEL.x + 6.5}
          cy={LABEL.y + 3}
          r="1.2"
        />
        <path
          className={css.stripMark}
          data-strip={look.strip}
          d={`M${LABEL.x + 10.5} ${LABEL.y + 3} H${LABEL.x + 16.5}`}
        />
        {lines.map((line) => (
          <g key={line.text}>
            {!line.small && (
              <text
                className={css.titleShade}
                x={middle + line.size * 0.06}
                y={TITLE_Y + line.y + line.size * 0.06}
                fontSize={line.size}
              >
                {line.text}
              </text>
            )}
            <text
              className={line.small ? css.subtitle : css.title}
              x={middle}
              y={TITLE_Y + line.y}
              fontSize={line.size}
            >
              {line.text}
            </text>
          </g>
        ))}
        <rect
          className={css.pill}
          x={LABEL.x + 4}
          y={LABEL.y + LABEL.height - 8}
          width="19"
          height="4.6"
          rx="2.3"
        />
        <rect
          className={css.pillSmall}
          x={LABEL.x + 25.5}
          y={LABEL.y + LABEL.height - 8}
          width="8"
          height="4.6"
          rx="2.3"
        />
        <circle
          className={css.badge}
          cx={LABEL.x + LABEL.width - 8.5}
          cy={LABEL.y + LABEL.height - 7.5}
          r="6.2"
        />
        <text
          className={css.badgeText}
          x={LABEL.x + LABEL.width - 8.5}
          y={LABEL.y + LABEL.height - 4.7}
          fontSize={look.badge.length > 1 ? 6.4 : 8.2}
        >
          {look.badge}
        </text>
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
