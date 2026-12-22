"use client"

import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react"
import { wheelTurns } from "@/lib/delay-lama/gestures"
import { monkFrameOffset } from "@/lib/delay-lama/monk-anim"
import {
  INFO_BUTTON,
  KNOB_RANGE_PX,
  KNOB_ZOOM,
  KNOBS,
  type KnobSpec,
  knobFrame,
  MONK,
  PANEL_H,
  PANEL_W,
  panelFitScale,
  panelScale,
  SLIDER_ZOOM,
  SLIDERS,
  type SliderSpec,
  sliderHandle,
  sliderTravel,
  springValue,
  THEME,
  WHEEL_STEP,
  XY_PAD,
  xyFromPoint,
} from "@/lib/delay-lama/panel"
import { P, PARAM_INFO } from "@/lib/delay-lama/params"
import type { DelayLama } from "../lib/use-delay-lama"
import { InfoOverlay } from "./InfoOverlay"

const px = (n: number) => `${n}px`
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

type Props = { lama: DelayLama; maxScale?: number }

/** below the page's lg breakpoint, where the panel stacks over the rest */
const NARROW = "(max-width: 1023.98px)"

/* the controls take every touch on them, so dragging one never scrolls or zooms the page */
const grab = { touchAction: "none" } as const

/*
 * The classic Delay Lama face, drawn as MonkSynth's editor draws it: the theme's bitmaps at their
 * own pixels in a 360 x 510 box, scaled by a whole number with no smoothing so it stays sharp.
 */
export function LamaPanel({ lama, maxScale = 2 }: Readonly<Props>) {
  const holder = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [info, setInfo] = useState(false)

  useEffect(() => {
    const el = holder.current
    if (!el) return
    const resize = () => {
      const parent = el.parentElement
      const w = parent?.clientWidth ?? PANEL_W
      if (!parent || !window.matchMedia(NARROW).matches) {
        setScale(panelScale(w, window.innerHeight - 96, maxScale))
        return
      }
      // the panel is the page's one column here: it takes the width inside the padding
      const cs = getComputedStyle(parent)
      const inner = w - Number.parseFloat(cs.paddingLeft) - Number.parseFloat(cs.paddingRight)
      setScale(panelFitScale(inner, window.innerHeight - 24, maxScale))
    }
    resize()
    const ro = new ResizeObserver(resize)
    if (el.parentElement) ro.observe(el.parentElement)
    window.addEventListener("resize", resize)
    return () => {
      ro.disconnect()
      window.removeEventListener("resize", resize)
    }
  }, [maxScale])

  const monk = monkFrameOffset(lama.monkFrame)

  return (
    <div
      ref={holder}
      className="relative mx-auto select-none"
      style={{
        width: px(PANEL_W * scale),
        height: px(PANEL_H * scale),
        WebkitTouchCallout: "none",
      }}
    >
      <div
        data-testid="lama-panel"
        className="absolute top-0 left-0 origin-top-left overflow-hidden"
        style={{
          width: px(PANEL_W),
          height: px(PANEL_H),
          transform: `scale(${scale})`,
          imageRendering: "pixelated",
          backgroundImage: `url(${THEME}/background.png)`,
          // the monk and the wood around the controls still scroll the page, without a
          // double-tap zoom; the pad, knobs and faders take their own touches
          touchAction: "manipulation",
        }}
      >
        <div
          data-testid="lama-monk"
          data-frame={lama.monkFrame}
          aria-hidden="true"
          className="absolute"
          style={{
            left: px(MONK.x),
            top: px(MONK.y),
            width: px(MONK.w),
            height: px(MONK.h),
            backgroundImage: `url(${THEME}/monk-strip.png)`,
            backgroundPosition: `${px(-monk.x)} ${px(-monk.y)}`,
          }}
        />

        <XYPad lama={lama} scale={scale} />

        {KNOBS.map((k) => (
          <Knob key={k.id} spec={k} lama={lama} />
        ))}
        {SLIDERS.map((s) => (
          <Slider key={s.id} spec={s} lama={lama} />
        ))}

        <button
          type="button"
          aria-label="About MonkSynth and Delay Lama"
          onClick={() => setInfo(true)}
          className="absolute cursor-pointer outline-none focus-visible:shadow-[0_0_0_2px_var(--color-gc-blue)]"
          style={{
            left: px(INFO_BUTTON.x),
            top: px(INFO_BUTTON.y),
            width: px(INFO_BUTTON.w),
            height: px(INFO_BUTTON.h),
          }}
        />

        {info && <InfoOverlay onClose={() => setInfo(false)} />}
      </div>
    </div>
  )
}

/*
 * The pad: a press is a note at the pad's pitch (C3 to C4 across) and vowel (u at the bottom, a
 * at the top), followed while held, with the crosshairs MonkSynth draws only while it tracks.
 */
function XYPad({ lama, scale }: Readonly<{ lama: DelayLama; scale: number }>) {
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  const at = (e: ReactPointerEvent) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return { x: 0.5, y: 0.5 }
    return xyFromPoint(
      XY_PAD.x + (e.clientX - r.left) / scale,
      XY_PAD.y + (e.clientY - r.top) / scale
    )
  }
  const send = (p: { x: number; y: number }) => {
    setPoint(p)
    lama.setParam(P.XYVowel, p.y)
    lama.setParam(P.XYPitchTarget, p.x)
  }
  const end = () => {
    if (!point) return
    setPoint(null)
    lama.setParam(P.XYNoteOn, 0)
  }

  return (
    <div
      ref={ref}
      data-testid="lama-xy"
      role="application"
      aria-label="Pitch and vowel pad: press to sing, move across for pitch and up for the vowel"
      className="absolute cursor-crosshair"
      style={{
        ...grab,
        left: px(XY_PAD.x),
        top: px(XY_PAD.y),
        width: px(XY_PAD.w),
        height: px(XY_PAD.h),
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        lama.setParam(P.XYNoteOn, 1)
        send(at(e))
      }}
      onPointerMove={(e) => point && send(at(e))}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      {point && (
        <>
          <span
            className="absolute left-0 h-px w-full bg-white/[0.627]"
            style={{ top: px(Math.floor((1 - point.y) * XY_PAD.h)) }}
          />
          <span
            className="absolute top-0 h-full w-px bg-white/[0.627]"
            style={{ left: px(Math.floor(point.x * XY_PAD.w)) }}
          />
          <span
            className="absolute size-2 rounded-full bg-white/[0.784]"
            style={{
              left: px(point.x * XY_PAD.w - 4),
              top: px((1 - point.y) * XY_PAD.h - 4),
            }}
          />
        </>
      )}
    </div>
  )
}

/* A press-and-drag gesture over a value: up or right is more, Shift is finer. */
function useDrag(
  value: number,
  onChange: (v: number) => void,
  pxPerUnit: number,
  zoom: number,
  axis: "y" | "x" | "both",
  onEnd?: (v: number) => void
) {
  const drag = useRef<{ last: number; v: number } | null>(null)
  const pos = (e: ReactPointerEvent) =>
    axis === "x" ? e.clientX : axis === "y" ? -e.clientY : e.clientX - e.clientY
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { last: pos(e), v: value }
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current
      if (!d) return
      const p = pos(e)
      // the pointer moves in screen pixels; the panel's are scaled, so divide by its zoom
      const scale = e.currentTarget.getBoundingClientRect().width / e.currentTarget.offsetWidth
      const step = (p - d.last) / scale / pxPerUnit / (e.shiftKey ? zoom : 1)
      d.last = p
      d.v = clamp01(d.v + step)
      onChange(d.v)
    },
    onPointerUp: () => {
      if (drag.current) onEnd?.(drag.current.v)
      drag.current = null
    },
    onPointerCancel: () => {
      if (drag.current) onEnd?.(drag.current.v)
      drag.current = null
    },
  }
}

function keyStep(e: React.KeyboardEvent, value: number, onChange: (v: number) => void) {
  const step = e.shiftKey ? WHEEL_STEP : WHEEL_STEP * 5
  const map: Record<string, number> = {
    ArrowUp: step,
    ArrowRight: step,
    ArrowDown: -step,
    ArrowLeft: -step,
    PageUp: 0.1,
    PageDown: -0.1,
  }
  if (e.key === "Home" || e.key === "End") {
    e.preventDefault()
    onChange(e.key === "Home" ? 0 : 1)
  } else if (map[e.key] !== undefined) {
    e.preventDefault()
    onChange(clamp01(value + map[e.key]))
  }
}

/* The wheel moves a control that has the focus by 0.01 a notch, as wheel-inc-value says, and
   the page does not scroll then. */
function useWheel(ref: React.RefObject<HTMLElement | null>, apply: (delta: number) => void) {
  const applyRef = useRef(apply)
  applyRef.current = apply
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      // over a control that was not pressed or tabbed to, the wheel is scrolling the page
      if (!wheelTurns(el, document.activeElement)) return
      e.preventDefault()
      const d = e.deltaY !== 0 ? -Math.sign(e.deltaY) : Math.sign(e.deltaX)
      applyRef.current(d * WHEEL_STEP)
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [ref])
}

function Knob({ spec, lama }: Readonly<{ spec: KnobSpec; lama: DelayLama }>) {
  const value = lama.params[spec.id]
  const set = (v: number) => lama.setParam(spec.id, v)
  const drag = useDrag(value, set, KNOB_RANGE_PX, KNOB_ZOOM, "both")
  const ref = useRef<HTMLDivElement>(null)
  useWheel(ref, (d) => set(clamp01(value + d)))
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={spec.label}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Number(value.toFixed(3))}
      aria-valuetext={PARAM_INFO[spec.id]?.display(value)}
      data-testid={`lama-knob-${spec.id}`}
      data-frame={knobFrame(value)}
      className="absolute cursor-ns-resize outline-none focus-visible:shadow-[0_0_0_2px_var(--color-gc-blue)]"
      style={{
        ...grab,
        left: px(spec.rect.x),
        top: px(spec.rect.y),
        width: px(spec.rect.w),
        height: px(spec.rect.h),
        backgroundImage: `url(${THEME}/${spec.image})`,
        backgroundPosition: `0 ${px(-knobFrame(value) * spec.rect.h)}`,
      }}
      onKeyDown={(e) => keyStep(e, value, set)}
      {...drag}
    />
  )
}

function Slider({ spec, lama }: Readonly<{ spec: SliderSpec; lama: DelayLama }>) {
  const value = lama.params[spec.id]
  const set = (v: number) => lama.setParam(spec.id, v)
  const spring = useRef<ReturnType<typeof setInterval> | null>(null)
  const stopSpring = () => {
    if (spring.current) clearInterval(spring.current)
    spring.current = null
  }
  // MonkSynth's controller springs the pitch bend home when the fader is let go
  const springHome = (from: number) => {
    if (spec.id !== P.PitchBend) return
    if (Math.abs(from - 0.5) <= 1e-4) return
    let elapsed = 0
    stopSpring()
    spring.current = setInterval(() => {
      elapsed += 16
      set(springValue(from, elapsed))
      if (elapsed >= 180) stopSpring()
    }, 16)
  }
  useEffect(
    () => () => {
      if (spring.current) clearInterval(spring.current)
    },
    []
  )
  const drag = useDrag(
    value,
    set,
    sliderTravel(spec),
    SLIDER_ZOOM,
    spec.vertical ? "y" : "x",
    springHome
  )
  const ref = useRef<HTMLDivElement>(null)
  useWheel(ref, (d) => set(clamp01(value + d)))
  const h = sliderHandle(spec, value)
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={spec.label}
      aria-orientation={spec.vertical ? "vertical" : "horizontal"}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Number(value.toFixed(3))}
      aria-valuetext={PARAM_INFO[spec.id]?.display(value)}
      data-testid={`lama-slider-${spec.id}`}
      className={`absolute outline-none focus-visible:shadow-[0_0_0_2px_var(--color-gc-blue)] ${spec.vertical ? "cursor-ns-resize" : "cursor-ew-resize"}`}
      style={{
        ...grab,
        left: px(spec.rect.x),
        top: px(spec.rect.y),
        width: px(spec.rect.w),
        height: px(spec.rect.h),
      }}
      onPointerDownCapture={stopSpring}
      onKeyDown={(e) => keyStep(e, value, set)}
      onKeyUp={(e) => e.key.startsWith("Arrow") && springHome(value)}
      {...drag}
    >
      <span
        className="pointer-events-none absolute"
        style={{
          left: px(h.x - spec.rect.x),
          top: px(h.y - spec.rect.y),
          width: px(spec.handle.w),
          height: px(spec.handle.h),
          backgroundImage: `url(${THEME}/${spec.image})`,
        }}
      />
    </div>
  )
}
