"use client"

import { type CSSProperties, type KeyboardEvent, type PointerEvent, useRef } from "react"
import type { ThemeImage } from "../lib/theme"

/** One design pixel of the 360x510 panel, scaled with the panel (the Stage is a size container). */
export const u = (n: number) => `calc(${n} * 100cqw / 360)`

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

type Common = {
  label: string
  value: number
  defaultValue: number
  onChange: (v: number) => void
  /** What a screen reader hears for the value. */
  text?: string
  style: CSSProperties
}

/** Pointer, wheel and keyboard handling shared by the knobs and faders. */
function useDrag(
  value: number,
  onChange: (v: number) => void,
  defaultValue: number,
  axis: "x" | "y" | "ky"
) {
  const start = useRef<{ x: number; y: number; v: number; scale: number } | null>(null)
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button !== 0) return
      const stage = e.currentTarget.closest("[data-stage]")
      const scale = (stage?.getBoundingClientRect().width ?? 360) / 360
      start.current = { x: e.clientX, y: e.clientY, v: value, scale }
      e.currentTarget.setPointerCapture(e.pointerId)
      e.preventDefault()
      e.currentTarget.focus()
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const s = start.current
      if (!s) return
      const rect = e.currentTarget.getBoundingClientRect()
      if (axis === "ky") {
        // a knob: drag up or down, 200 design pixels for the full range (MonkSynth's knob-range)
        onChange(clamp01(s.v + (s.y - e.clientY) / (200 * s.scale)))
      } else if (axis === "x") {
        onChange(clamp01((e.clientX - rect.left) / rect.width))
      } else {
        onChange(clamp01(1 - (e.clientY - rect.top) / rect.height))
      }
    },
    onPointerUp() {
      start.current = null
    },
    onDoubleClick() {
      onChange(defaultValue)
    },
    onKeyDown(e: KeyboardEvent<HTMLElement>) {
      const step = e.shiftKey ? 0.1 : 0.01
      const dir = ["ArrowRight", "ArrowUp"].includes(e.key)
        ? 1
        : ["ArrowLeft", "ArrowDown"].includes(e.key)
          ? -1
          : 0
      if (dir) {
        onChange(clamp01(value + dir * step))
        e.preventDefault()
      } else if (e.key === "Home") onChange(0)
      else if (e.key === "End") onChange(1)
    },
  }
}

const focusRing = "outline-none focus-visible:shadow-[0_0_0_2px_var(--color-gc-blue)]"

type KnobProps = Common & {
  /** The theme's 60-frame filmstrip, if it has one. */
  strip?: ThemeImage
}

/** A 50x50 rotary knob: the theme's filmstrip, or one drawn (270 degrees from 135). */
export function Knob({
  label,
  value,
  defaultValue,
  onChange,
  text,
  style,
  strip,
}: Readonly<KnobProps>) {
  const drag = useDrag(value, onChange, defaultValue, "ky")
  const frame = Math.round(clamp01(value) * 59)
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Number(value.toFixed(2))}
      aria-valuetext={text}
      title={`${label}: ${text ?? value.toFixed(2)} (double-click resets)`}
      className={`absolute cursor-ns-resize touch-none rounded-full ${focusRing}`}
      style={{ ...style, width: u(50), height: u(50) }}
      {...drag}
      onWheel={(e) => onChange(clamp01(value - Math.sign(e.deltaY) * 0.01))}
    >
      {strip ? (
        <div
          className="size-full"
          style={{
            backgroundImage: `url(${strip.src})`,
            backgroundSize: "100% 6000%",
            backgroundPosition: `0 ${(frame / 59) * 100}%`,
            backgroundRepeat: "no-repeat",
          }}
        />
      ) : (
        <svg viewBox="-25 -25 50 50" className="size-full" aria-hidden="true">
          <circle r="22" fill="#2a1410" stroke="#e8b84a" strokeWidth="2" />
          <circle r="16" fill="#6b2a1c" />
          <line
            x1="0"
            y1="-5"
            x2="0"
            y2="-16"
            stroke="#f6e7c1"
            strokeWidth="3"
            strokeLinecap="round"
            transform={`rotate(${-135 + 270 * clamp01(value)})`}
          />
        </svg>
      )}
    </div>
  )
}

type FaderProps = Common & {
  orientation: "horizontal" | "vertical"
  width: number
  height: number
  /** The theme's handle picture, if it has one. */
  handle?: ThemeImage
  /** Handle size when drawn. */
  handleSize: { w: number; h: number }
  /** Draw a groove under the handle (the default look has no baked-in track). */
  groove?: boolean
}

/** A fader: horizontal ones fill left to right, vertical ones bottom to top. */
export function Fader({
  label,
  value,
  defaultValue,
  onChange,
  text,
  style,
  orientation,
  width,
  height,
  handle,
  handleSize,
  groove = true,
}: Readonly<FaderProps>) {
  const horizontal = orientation === "horizontal"
  const drag = useDrag(value, onChange, defaultValue, horizontal ? "x" : "y")
  const hw = handle ? handle.width : handleSize.w
  const hh = handle ? handle.height : handleSize.h
  const v = clamp01(value)
  const pos: CSSProperties = horizontal
    ? { left: `calc((100% - ${u(hw)}) * ${v})`, top: `calc(50% - ${u(hh)} / 2)` }
    : { top: `calc((100% - ${u(hh)}) * ${1 - v})`, left: `calc(50% - ${u(hw)} / 2)` }
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation={orientation}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Number(value.toFixed(2))}
      aria-valuetext={text}
      title={`${label}: ${text ?? value.toFixed(2)} (double-click resets)`}
      className={`absolute touch-none ${horizontal ? "cursor-ew-resize" : "cursor-ns-resize"} ${focusRing}`}
      style={{ ...style, width: u(width), height: u(height) }}
      {...drag}
      onWheel={(e) => onChange(clamp01(value - Math.sign(e.deltaY) * 0.01))}
    >
      {groove && !handle && (
        <span
          className="absolute rounded-full bg-black/40"
          style={
            horizontal
              ? { left: 0, right: 0, top: "calc(50% - 2px)", height: 4 }
              : { top: 0, bottom: 0, left: "calc(50% - 2px)", width: 4 }
          }
        />
      )}
      {handle ? (
        // biome-ignore lint/performance/noImgElement: a theme's own picture at its natural size
        <img
          src={handle.src}
          alt=""
          draggable={false}
          className="pointer-events-none absolute max-w-none"
          style={{ ...pos, width: u(hw), height: u(hh) }}
        />
      ) : (
        <span
          className="pointer-events-none absolute rounded-md border border-[#2a1410] bg-[#e8b84a]"
          style={{ ...pos, width: u(hw), height: u(hh) }}
        />
      )}
    </div>
  )
}
