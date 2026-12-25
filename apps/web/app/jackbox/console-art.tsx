"use client"

import { type CSSProperties, useId, useRef } from "react"
import type { BoxLook } from "./bookcase-layout"
import { CART_LABEL, labelShown } from "./cart-cover"
import css from "./console.module.css"
import {
  CART_VIEW,
  COVER_SIZE,
  cartTint,
  FRONT_CLIP,
  labelMatrix,
  onLabel,
  SHEET,
  VIEW,
} from "./console-draw"
import { coverFailed, useCoverPicture } from "./cover-load"

/*
 * The console and its cartridge: Martin's picture, traced, not drawn here. The traced layers
 * are in one sheet (public/jackbox/console.svg, fetched once and kept by the browser) and are
 * put on the page by id, in the picture's own pixels, so nothing here has a shape of its own:
 *
 *   #base   the whole console with the slot empty and the two keys lifted off the deck;
 *   #cart   the cartridge, foot and all, its four plastics as CSS variables;
 *   #eject-seat, #eject-top, #play-seat, #play-top   the two round keys, side and top;
 *   #slot-a, #slot-b, #window   the two slot lights and the deck window, with no colour.
 *
 * What stands in front of the cartridge is #base again, clipped to what is under the top of
 * the slot's front wall (FRONT_CLIP), so the two never part along a seam.
 */

const VIEW_BOX = `${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`
const CART_VIEW_BOX = `${CART_VIEW.x} ${CART_VIEW.y} ${CART_VIEW.width} ${CART_VIEW.height}`
const part = (id: string) => `${SHEET}#${id}`

/** The inside of the label's own traced border, down to its hidden end: where a cover goes. */
const LABEL_CLIP =
  "M475.8 352C475.2 353.2 476.8 355.5 477.1 357C477.6 359.2 477.6 373 477.1 374.6C476.8 375.6 475.9 376.5 475.1 377.1C475 377.2 474.9 377.3 474.7 377.3C474.4 377.5 474 377.7 473.6 377.7C471.7 378.1 469.2 377.7 467.5 376.9C465.8 376.1 464.2 374.9 462.5 374C457.8 371.4 453.2 368.8 448.5 366.2C432.5 357.2 416.7 348.1 400.8 339.1C388.8 332.4 376.9 325.5 364.9 318.9C359.7 316.1 354.7 313.1 349.6 310.3C346.7 308.6 343.6 307.2 340.9 305.2C338.1 303.2 335.6 300.8 333.7 297.9C332.9 296.7 332.4 295.3 331.6 294.2C331.3 293.7 330.8 293.4 330.5 293C330 292.3 329.9 277 330.2 275.2C330.4 273.8 331.7 272.2 331.7 271C331.7 270.4 331.2 270 331 269.5C330.5 268.5 330.4 266.9 330.4 265.8C330.3 248.6 330.7 231.3 330.8 214C330.8 206.8 330.9 199.6 330.9 192.4C330.9 189.6 330.5 185.8 331.1 183.1C331.4 181.8 332.5 179.7 333.8 179C334.9 178.3 337.6 178.6 338.9 178.9C340.9 179.3 350.8 185.4 353.3 186.8C371.4 196.9 389.4 207.2 407.5 217.4C416.5 222.5 425.4 227.5 434.4 232.6C439.2 235.2 444.3 237.7 448.8 240.8C449.6 241.3 450.8 241.6 451.7 242.2C456.4 245 461.5 247.4 466.1 250.4C469.5 252.6 472.6 255.4 474.7 258.8C476.2 261.3 477.2 263.8 477.7 266.6C478.5 271.7 478 277.4 478 282.6C478 293.5 478.2 304.6 477.8 315.5C477.7 317.3 477.3 319.2 477.2 321.1C477.1 328.4 477.2 335.6 477.2 342.9C477.2 345.1 477.6 348.3 477.1 350.4C476.9 351.1 476.3 351.6 475.8 352Z"

const COVER_ON_LABEL = labelMatrix()
const [MARK_X, MARK_Y] = onLabel(0.5, 0.56)

/** The console behind the cartridge: all of it, with the slot open. */
export function ConsoleBack() {
  return (
    <svg className={css.layer} viewBox={VIEW_BOX} aria-hidden="true">
      <use href={part("base")} />
    </svg>
  )
}

/** What is in front of the cartridge (the slot's front wall and all under it), the lights
 * that show what the machine is doing, and the two keys. */
export function ConsoleFront() {
  const clip = useId()
  return (
    <svg className={css.layer} viewBox={VIEW_BOX} aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <polygon points={FRONT_CLIP.map((p) => p.join(",")).join(" ")} />
        </clipPath>
      </defs>
      <use href={part("base")} clipPath={`url(#${clip})`} />
      <use className={css.window} href={part("window")} />
      <use className={css.slotLight} href={part("slot-a")} />
      <use className={css.slotLight} href={part("slot-b")} />
      <use href={part("eject-seat")} />
      <use className={`${css.keyTop} ${css.ejectTop}`} href={part("eject-top")} />
      <use href={part("play-seat")} />
      <use className={`${css.keyTop} ${css.playTop}`} href={part("play-top")} />
    </svg>
  )
}

/**
 * The picked pack as the picture's cartridge. Its label is the pack's cover when there is one
 * (cart-cover.ts), laid onto the label's parallelogram inside the label's own traced border,
 * and its plastics are flat tones of the cover's colour. A pack with no picture, or whose
 * picture does not load, keeps the picture's own label bars, with the pack's short mark over
 * them. Sized by its parent, which has CART_ASPECT.
 */
export function CartArt({ look }: Readonly<{ look: BoxLook }>) {
  const { cover } = look
  const picture = CART_LABEL === "cover" ? cover.art : null
  const shown = labelShown(cover, useCoverPicture(picture))
  // A picture that came while the cartridge was already up is faded in, not switched on.
  const waited = useRef(false)
  if (shown === "blank") waited.current = true
  const tint =
    shown !== "drawn" && cover.shell
      ? cartTint(cover.shell, cover.ring)
      : cartTint(look.palette.bg, look.palette.accent)
  const style = {
    "--jbx-face": tint.face,
    "--jbx-top": tint.top,
    "--jbx-side": tint.side,
    "--jbx-ring": tint.ring,
    "--badge-bg": look.badgeBg,
    "--badge-ink": look.badgeInk,
  } as CSSProperties
  // Its own on every drawing: the cartridge in the slot and the one in the air are both on the
  // page at once, and a clip two drawings share is lost with whichever is hidden.
  const clip = useId()
  return (
    <svg
      className={css.cartArt}
      viewBox={CART_VIEW_BOX}
      style={style}
      data-label={shown}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clip}>
          <path d={LABEL_CLIP} />
        </clipPath>
      </defs>
      <use href={part("cart")} />
      {shown !== "drawn" && (
        <g clipPath={`url(#${clip})`}>
          <path className={css.labelBlank} d={LABEL_CLIP} />
          {shown === "picture" && picture && (
            <image
              className={waited.current ? css.pictureLate : undefined}
              href={picture}
              width={COVER_SIZE.width}
              height={COVER_SIZE.height}
              preserveAspectRatio="none"
              transform={COVER_ON_LABEL}
              // A picture that will not draw after all gives way to the picture's own label.
              onError={() => coverFailed(picture)}
            />
          )}
        </g>
      )}
      {/* The label's own dark border, over the edge of whatever is laid in it. */}
      {shown !== "drawn" && <path className={css.labelEdge} d={LABEL_CLIP} />}
      {shown === "drawn" && (
        // The pack's short mark, set in the label's plane.
        <g transform={`translate(${MARK_X} ${MARK_Y}) skewY(29.47)`}>
          <rect className={css.badge} x="-34" y="-19" width="68" height="38" rx="8" />
          <text
            className={css.badgeText}
            y="9.5"
            fontSize={look.badge.length > 2 ? 20 : 27}
            textLength={look.badge.length > 3 ? 56 : undefined}
            lengthAdjust="spacingAndGlyphs"
          >
            {look.badge}
          </text>
        </g>
      )}
    </svg>
  )
}
