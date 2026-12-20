"use client"

import { useEffect, useState } from "react"
import {
  COLUMN_WIDTH,
  FRAME_SIZE,
  framePosition,
  idleTick,
  initialIdle,
  TICK_MS,
  vowelFrame,
} from "../lib/monk-anim"
import type { ThemeImage } from "../lib/theme"
import { u } from "./Controls"

type Props = {
  noteActive: boolean
  vowel: number
  /** The theme's sprite sheet (5x6 frames, 314 px apart, 311 px square), if it has one. */
  strip?: ThemeImage
}

/** The frame to show: the idle animation between notes, the vowel's frame during one. */
export function useMonkFrame(noteActive: boolean, vowel: number): number {
  const [idle, setIdle] = useState(initialIdle)

  useEffect(() => {
    if (noteActive) return
    setIdle(initialIdle()) // a note just ended: hold on frame 5 again
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduce) return
    const timer = window.setInterval(() => setIdle(idleTick), TICK_MS)
    return () => window.clearInterval(timer)
  }, [noteActive])

  return noteActive ? vowelFrame(vowel) : idle.frame
}

/** Where a frame's mouth sits for the drawn monk: openness by vowel [a, e, i, o, u]. */
const MOUTHS = [
  { w: 22, h: 26 }, // a
  { w: 30, h: 12 }, // e
  { w: 34, h: 5 }, // i
  { w: 15, h: 20 }, // o
  { w: 9, h: 11 }, // u
] as const
const IDLE_MOUTHS = [
  { w: 12, h: 4 },
  { w: 10, h: 3 },
  { w: 14, h: 1.5 },
  { w: 10, h: 5 },
  { w: 13, h: 7 },
  { w: 14, h: 1.5 },
] as const

function mouthFor(frame: number) {
  if (frame < 6) return IDLE_MOUTHS[frame]
  const pos = ((frame - 6) / 23) * 4
  const i = Math.min(3, Math.floor(pos))
  const t = pos - i
  const a = MOUTHS[i]
  const b = MOUTHS[i + 1]
  return { w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t }
}

/** The built-in monk, drawn in code: a round head and robe whose mouth follows the frame. */
function DrawnMonk({ frame }: Readonly<{ frame: number }>) {
  const { w, h } = mouthFor(frame)
  const blink = frame === 2
  const singing = frame >= 6
  return (
    <svg viewBox="0 0 311 311" className="size-full" role="img" aria-label="A monk, singing">
      <ellipse cx="155" cy="150" rx="140" ry="136" fill="#7a2b1b" opacity="0.35" />
      <path d="M40 311 C48 232 98 214 155 214 C212 214 262 232 270 311 Z" fill="#c2561f" />
      <path
        d="M120 214 C132 252 178 252 190 214 L190 311 L120 311 Z"
        fill="#e8b84a"
        opacity="0.9"
      />
      <rect x="135" y="186" width="40" height="40" rx="12" fill="#d9a074" />
      <ellipse cx="86" cy="140" rx="12" ry="20" fill="#d9a074" />
      <ellipse cx="224" cy="140" rx="12" ry="20" fill="#d9a074" />
      <ellipse cx="155" cy="128" rx="68" ry="78" fill="#e8b48a" />
      <path
        d="M104 84 C126 66 184 66 206 84"
        stroke="#f6d3b0"
        strokeWidth="6"
        fill="none"
        opacity="0.6"
        strokeLinecap="round"
      />
      {blink ? (
        <>
          <path
            d="M115 124 q14 9 28 0"
            stroke="#3a1a10"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M167 124 q14 9 28 0"
            stroke="#3a1a10"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <ellipse cx="129" cy="122" rx="8" ry="9" fill="#2a1410" />
          <ellipse cx="181" cy="122" rx="8" ry="9" fill="#2a1410" />
          <circle cx="132" cy="119" r="2.5" fill="#fff" />
          <circle cx="184" cy="119" r="2.5" fill="#fff" />
        </>
      )}
      <path
        d={
          singing
            ? "M112 103 q16 -12 32 -2 M166 101 q16 -10 32 2"
            : "M112 106 q16 -7 32 0 M166 106 q16 -7 32 0"
        }
        stroke="#3a1a10"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M155 128 q-7 22 0 28 q7 2 10 -2"
        stroke="#b9805a"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <ellipse cx="155" cy="178" rx={w} ry={h} fill="#4a1410" />
      {h > 8 && <ellipse cx="155" cy={178 + h * 0.45} rx={w * 0.55} ry={h * 0.35} fill="#c4574d" />}
    </svg>
  )
}

/**
 * The monk: MonkSynth's sprite sheet at 311x311 where monk_view.cpp puts it, source rectangle
 * (column x 314, row x 311), or the drawn monk when the theme has no sheet.
 */
export function MonkFace({ noteActive, vowel, strip }: Readonly<Props>) {
  const frame = useMonkFrame(noteActive, vowel)
  const { column, row } = framePosition(frame)
  return (
    <div
      className="pointer-events-none absolute overflow-hidden"
      style={{ left: u(22), top: u(4), width: u(FRAME_SIZE), height: u(FRAME_SIZE) }}
    >
      {strip ? (
        // biome-ignore lint/performance/noImgElement: a sprite sheet cropped by position, not a photo
        <img
          src={strip.src}
          alt=""
          draggable={false}
          className="absolute max-w-none"
          style={{
            width: u(strip.width),
            height: u(strip.height),
            left: u(-column * COLUMN_WIDTH),
            top: u(-row * FRAME_SIZE),
            imageRendering: "auto",
          }}
        />
      ) : (
        <DrawnMonk frame={frame} />
      )}
    </div>
  )
}
