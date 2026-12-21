/*
 * The classic panel's layout, from MonkSynth's cpp/resources/editor.uidesc (MIT, Jonathan
 * Taylor), and how VSTGUI draws its controls: CAnimKnob filmstrips of 60 frames and CSlider
 * handles, all in the panel's own 360 x 510 pixels.
 */

import { P } from "./params"

export const PANEL_W = 360
export const PANEL_H = 510
export const THEME = "/delay-lama/themes/classic"

type Rect = { x: number; y: number; w: number; h: number }

/*
 * The uidesc puts the monk at (22, 4), but the frames are cut from the background at (22, 5):
 * there their edges meet the background seamlessly (panel.test.ts measures it), at 4 they sit a
 * pixel high. Either way the opaque frame covers the yellow "not enough memory" box.
 */
export const MONK: Rect = { x: 22, y: 5, w: 311, h: 311 }
export const INFO_BUTTON: Rect = { x: 285, y: 298, w: 39, h: 35 }
export const XY_PAD: Rect = { x: 96, y: 362, w: 165, h: 80 }

export type KnobSpec = { id: number; image: string; rect: Rect; label: string }
export const KNOBS: readonly KnobSpec[] = [
  { id: P.PortTime, image: "knob-left.png", rect: { x: 21, y: 448, w: 50, h: 50 }, label: "Glide" },
  {
    id: P.HeadSize,
    image: "knob-right.png",
    rect: { x: 293, y: 447, w: 50, h: 50 },
    label: "Head size",
  },
]

export type SliderSpec = {
  id: number
  image: string
  rect: Rect
  handle: { w: number; h: number }
  vertical: boolean
  label: string
}
export const SLIDERS: readonly SliderSpec[] = [
  {
    id: P.Vowel,
    image: "fader-right-sm.png",
    rect: { x: 86, y: 358, w: 10, h: 89 },
    handle: { w: 10, h: 10 },
    vertical: true,
    label: "Vowel",
  },
  {
    id: P.PitchBend,
    image: "fader-down-sm.png",
    rect: { x: 91, y: 352, w: 175, h: 10 },
    handle: { w: 10, h: 10 },
    vertical: false,
    label: "Pitch bend",
  },
  {
    id: P.Delay,
    image: "fader-down-large.png",
    rect: { x: 102, y: 479, w: 155, h: 22 },
    handle: { w: 20, h: 17 },
    vertical: false,
    label: "Delay",
  },
]

export const KNOB_FRAMES = 60
/** the knobs' knob-range: pixels of drag for the whole range */
export const KNOB_RANGE_PX = 200
/** wheel-inc-value of every control */
export const WHEEL_STEP = 0.01
/** zoom-factor: how much finer a drag is with Shift held */
export const KNOB_ZOOM = 1.5
export const SLIDER_ZOOM = 10

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** CAnimKnob::draw: the frame is the value's share of 59 frames, rounded down. */
export function knobFrame(value: number): number {
  return Math.floor(clamp01(value) * (KNOB_FRAMES - 1))
}

/*
 * CSlider's handle, at its top-left in the panel. A vertical slider has its least value at the
 * bottom (reverse-orientation false), a horizontal one at the left; the handle sits against the
 * control's top or left edge (handle-offset 0, 0).
 */
export function sliderHandle(s: SliderSpec, value: number): { x: number; y: number } {
  const v = clamp01(value)
  if (s.vertical) {
    const range = s.rect.h - s.handle.h
    return { x: s.rect.x, y: s.rect.y + Math.round((1 - v) * range) }
  }
  const range = s.rect.w - s.handle.w
  return { x: s.rect.x + Math.round(v * range), y: s.rect.y }
}

/** The pixels a slider's handle travels: its value moves 1 over this far. */
export function sliderTravel(s: SliderSpec): number {
  return s.vertical ? s.rect.h - s.handle.h : s.rect.w - s.handle.w
}

/** The XY pad's two values from a point in panel pixels: x is pitch, y (inverted) the vowel. */
export function xyFromPoint(px: number, py: number): { x: number; y: number } {
  return {
    x: clamp01((px - XY_PAD.x) / XY_PAD.w),
    y: 1 - clamp01((py - XY_PAD.y) / XY_PAD.h),
  }
}

/** The page's whole-number scale for the panel, so each of its pixels stays square and sharp. */
export function panelScale(width: number, height: number, max = 2): number {
  const s = Math.floor(Math.min(width / PANEL_W, height / PANEL_H))
  if (s >= 1) return Math.min(s, max)
  // narrower than the panel: shrink it to fit, the one case that cannot stay sharp
  return Math.max(0.5, Math.min(width / PANEL_W, 1))
}

/*
 * A phone's or tablet's scale: the panel takes the whole width it is given, by a fraction if it
 * must, since a phone has no room to spare for a whole-number margin. It stops at max, and where
 * the screen is short (a phone turned sideways) at its own size, as it cannot fit the height
 * there without its controls getting too small to touch.
 */
export function panelFitScale(width: number, height: number, max = 2): number {
  const tall = Math.max(1, height / PANEL_H)
  return Math.max(0.5, Math.min(width / PANEL_W, tall, max))
}

/* The pitch bend fader springs back to the middle when let go, eased out over 180 ms. */
export const SPRING_MS = 180
export function springValue(from: number, elapsedMs: number): number {
  const t = Math.min(1, elapsedMs / SPRING_MS)
  const e = 1 - (1 - t) ** 3
  return from + (0.5 - from) * e
}
