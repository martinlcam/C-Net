"use client"

import { useEffect, useRef } from "react"

type Point = { x: number; y: number }

/* an ear as the body sees it: where its tip is, which way it points, how long it is */
type Ear = { tipX: number; tipY: number; dirX: number; dirY: number; length: number }

export type BlobMood = "watching" | "shut" | "sorry"

type Props = {
  /** `shut`: a hidden password is being typed. `sorry`: something went wrong. */
  mood?: BlobMood
  /** A point in the window to look at instead of the pointer, e.g. the caret. */
  lookAt?: Point | null
  className?: string
}

/* a terminal's grid: characters about 0.6 as wide as they are tall, set at
   their natural spacing so they read as letters, not as a dot screen */
const COLS = 44
const ROWS = 26
const GLYPH = 0.6
const CELL_W = 2 / COLS
const CELL_H = CELL_W / GLYPH
/* from the blob's thin edge to its middle */
const RAMP = ".:;~=+*o"

/* seconds for the eyes to settle: short enough to feel attached to the pointer */
const LOOK_TAU = 0.03
/* the lids take about a quarter of a second for a password, so the closing is
   seen; a blink stays a flick */
const LID_TAU = 0.075
const BLINK_TAU = 0.03
const BLINK_S = 0.12
/* frames stop while the tab is hidden; the time away is not played back */
const MAX_FRAME_S = 0.1

/* he sits low in the grid, leaving the rows above him for his ears */
const CENTRE_Y = 0.11
const FLOOR_Y = 0.83
const EYE_X = 0.25
const EYE_Y = -0.07
/* each ear is a triangle leaning out from the top of his head, its base buried in the body */
const EAR_LEAN = 0.56
const EAR_HEIGHT = 0.3
const EAR_HALF_WIDTH = 0.3
const EAR_ROOT = 0.45
/* when he is sorry they fold out and down; the fold takes about a quarter of a second */
const EAR_DROOP_LEAN = 0.3
const EAR_DROOP_TAU = 0.075
/* his mouth, which only shows when he is sorry, hangs this far under the eyes */
const MOUTH_Y = 0.19
/* how far the eyes travel, and how near the pointer may come before they ease off */
const LOOK_X = 0.12
const LOOK_Y = 0.1
const LOOK_NEAR = 140
/* each eye is this many characters, drawn off the grid so it glides */
const EYE_ROWS = ["@@@", "@@@", "@@@"]

/* the outline is a circle with a few slow waves running round it, wider
   toward the floor, so he never holds one shape */
function radius(angle: number, time: number) {
  return (
    0.74 +
    0.09 * Math.sin(angle) +
    0.045 * Math.sin(3 * angle + time * 1.3) +
    0.03 * Math.sin(5 * angle - time * 0.9) +
    0.025 * Math.sin(2 * angle + time * 0.7)
  )
}

/**
 * C-Net's mascot: Bugcat as an amorphous blob with two ears and two eyes, drawn as characters on a canvas. His outline drifts, his eyes
 * follow the pointer (or whatever `lookAt` names), and he blinks now and then.
 * He shuts his eyes while a hidden password is typed, and on error pages they
 * are crossed out, his ears fold down and a small mouth turns down.
 */
export function AsciiBlob({ mood = "watching", lookAt = null, className }: Readonly<Props>) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const moodRef = useRef(mood)
  const lookAtRef = useRef(lookAt)
  moodRef.current = mood
  lookAtRef.current = lookAt

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext("2d")
    if (!el || !ctx) return

    const styles = getComputedStyle(el)
    const body = styles.getPropertyValue("--color-gc-blue").trim() || "#70daed"
    const ink = styles.getPropertyValue("--color-gc-ink").trim() || "#161616"
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const mono = styles.getPropertyValue("--font-mono").trim() || "ui-monospace, monospace"

    const pointer: Point = { x: window.innerWidth / 2, y: 0 }
    const onMove = (event: PointerEvent) => {
      pointer.x = event.clientX
      pointer.y = event.clientY
    }
    window.addEventListener("pointermove", onMove)

    let cellW = 0
    let cellH = 0
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      cellW = el.clientWidth / COLS
      cellH = cellW / GLYPH
      el.width = Math.round(el.clientWidth * dpr)
      el.height = Math.round(cellH * ROWS * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.font = `600 ${cellH * 0.95}px ${mono}`
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)

    /* canvas px for a point in the blob's own units (x and y both in half-widths) */
    const px = (x: number) => (x / CELL_W + COLS / 2) * cellW
    const py = (y: number) => (y / CELL_H + ROWS / 2) * cellH

    let frame = 0
    let last: number | null = null
    let time = 0
    let lid = 1
    let lookX = 0
    let lookY = 0
    let blinkIn = 2.5
    let blinkLeft = 0
    let wasHiding = false
    let droop = moodRef.current === "sorry" ? 1 : 0
    let ears: Ear[] = []

    // the eyes turn all the way toward anything further off than LOOK_NEAR
    const turnEyes = (dt: number, sorry: boolean) => {
      const box = el.getBoundingClientRect()
      const target = lookAtRef.current ?? pointer
      const dx = target.x - (box.left + box.width / 2)
      const dy = target.y - (box.top + py(EYE_Y))
      const far = Math.hypot(dx, dy)
      const turn = far === 0 || sorry ? 0 : Math.min(1, far / LOOK_NEAR) / far
      const ease = still ? 1 : 1 - Math.exp(-dt / LOOK_TAU)
      lookX += (dx * turn * LOOK_X - lookX) * ease
      lookY += (dy * turn * LOOK_Y - lookY) * ease
    }

    const blink = (dt: number) => {
      blinkIn -= dt
      if (blinkIn <= 0) {
        blinkLeft = BLINK_S
        blinkIn = 3 + Math.random() * 3
      }
      blinkLeft = Math.max(0, blinkLeft - dt)
    }

    const moveLids = (dt: number) => {
      const hiding = moodRef.current === "shut"
      const lidTarget = hiding || blinkLeft > 0 ? 0 : 1
      // hiding, and opening up again afterwards, are slower than a blink
      if (hiding) wasHiding = true
      else if (lid > 0.98) wasHiding = false
      const lidTau = wasHiding ? LID_TAU : BLINK_TAU
      lid += (lidTarget - lid) * (still ? 1 : 1 - Math.exp(-dt / lidTau))
    }

    // the ears ride the outline, so they sway with the rest of him
    const placeEars = (dt: number, sorry: boolean) => {
      droop += ((sorry ? 1 : 0) - droop) * (still ? 1 : 1 - Math.exp(-dt / EAR_DROOP_TAU))
      ears = [-1, 1].map((side) => {
        const lean = side * (EAR_LEAN + EAR_DROOP_LEAN * droop)
        const dirX = Math.sin(lean)
        const dirY = -Math.cos(lean)
        const reach = radius(Math.atan2(dirY, dirX), time) + EAR_HEIGHT * (1 - 0.2 * droop)
        return {
          tipX: dirX * reach,
          tipY: CENTRE_Y + dirY * reach,
          dirX,
          dirY,
          length: reach - EAR_ROOT,
        }
      })
    }

    // how deep a point is inside the nearer ear: 0 at its edge, negative outside
    const earDepth = (x: number, y: number) => {
      let deepest = -1
      for (const ear of ears) {
        const dx = x - ear.tipX
        const dy = y - ear.tipY
        const along = -(dx * ear.dirX + dy * ear.dirY) / ear.length
        if (along < 0 || along > 1) continue
        const across = Math.abs(dx * ear.dirY - dy * ear.dirX)
        deepest = Math.max(deepest, (EAR_HALF_WIDTH * along - across) * 3)
      }
      return deepest
    }

    // the character for one cell of the body, or nothing outside it and in the eye pockets
    const bodyChar = (x: number, y: number, eyeY: number) => {
      const reach = radius(Math.atan2(y - CENTRE_Y, x), time)
      // depth runs from 0 at the outline (or the floor he sits on) to 1 at the middle
      const depth = Math.min(
        Math.max(1 - Math.hypot(x, y - CENTRE_Y) / reach, earDepth(x, y)),
        (FLOOR_Y - y) / reach + 0.12
      )
      if (depth <= 0) return null

      // the pocket closes with the lids, so the body fills in over the eye
      const ex = (Math.abs(x) - EYE_X - lookX * Math.sign(x)) / (CELL_W * 2.3)
      const ey = (y - eyeY) / (CELL_H * (0.6 + 1.3 * lid))
      if (ex * ex + ey * ey < 1) return null

      // when he is sorry, a smaller pocket for his mouth
      if (moodRef.current === "sorry") {
        const mx = (x - lookX) / (CELL_W * 1.6)
        const my = (y - eyeY - MOUTH_Y) / (CELL_H * 0.75)
        if (mx * mx + my * my < 1) return null
      }

      return RAMP[Math.min(RAMP.length - 1, Math.floor((depth / 0.45) * RAMP.length))]
    }

    const drawBody = (eyeY: number) => {
      ctx.fillStyle = body
      for (let row = 0; row < ROWS; row++) {
        const y = (row + 0.5 - ROWS / 2) * CELL_H
        if (y > FLOOR_Y) continue
        for (let col = 0; col < COLS; col++) {
          const char = bodyChar((col + 0.5 - COLS / 2) * CELL_W, y, eyeY)
          if (char) ctx.fillText(char, (col + 0.5) * cellW, (row + 0.5) * cellH)
        }
      }
    }

    const drawEye = (cx: number, cy: number, sorry: boolean) => {
      if (sorry) {
        ctx.fillText("\\/", cx, cy - cellH / 2)
        ctx.fillText("/\\", cx, cy + cellH / 2)
        return
      }
      if (lid < 0.12) {
        ctx.fillText("---", cx, cy)
        return
      }
      for (let i = 0; i < EYE_ROWS.length; i++) {
        // the lids close from top and bottom toward the middle row
        const offset = (i - (EYE_ROWS.length - 1) / 2) * lid
        ctx.fillText(EYE_ROWS[i], cx, cy + offset * cellH)
      }
    }

    const draw = (now: number) => {
      const dt = last === null ? 0 : Math.min(MAX_FRAME_S, Math.max(0, now - last) / 1000)
      last = now
      if (!still) time += dt
      const sorry = moodRef.current === "sorry"

      turnEyes(dt, sorry)
      if (!still && !sorry) blink(dt)
      moveLids(dt)
      placeEars(dt, sorry)

      const eyeY = EYE_Y + lookY
      ctx.clearRect(0, 0, el.clientWidth, cellH * ROWS)
      drawBody(eyeY)
      ctx.fillStyle = ink
      for (const side of [-1, 1]) drawEye(px(side * EYE_X + lookX), py(eyeY), sorry)
      if (sorry) ctx.fillText("^", px(lookX), py(eyeY + MOUTH_Y))

      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener("pointermove", onMove)
    }
  }, [])

  return (
    <canvas
      ref={canvas}
      className={className}
      style={{ aspectRatio: `${COLS * GLYPH} / ${ROWS}` }}
      role="img"
      aria-label="Bugcat, the C-Net mascot, as a small blue blob with cat ears"
    />
  )
}
