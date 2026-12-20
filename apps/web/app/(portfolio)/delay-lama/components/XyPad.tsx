"use client"

import { type PointerEvent, useRef, useState } from "react"
import { u } from "./Controls"

type Props = {
  onDown: (pitch: number, vowel: number) => void
  onMove: (pitch: number, vowel: number) => void
  onUp: () => void
}

/**
 * The XY pad (xy_pad.cpp): across is pitch, C3 to C4; up is vowel. It sings while held, with a
 * crosshair and dot drawn over the art, which is transparent here as it is in the plugin.
 */
export function XyPad({ onDown, onMove, onUp }: Readonly<Props>) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const tracking = useRef(false)

  const read = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    setAt({ x, y })
    return { pitch: x, vowel: 1 - y }
  }

  return (
    <div
      role="application"
      aria-label="XY pad: hold and drag. Left to right is pitch, bottom to top is vowel."
      className="absolute cursor-crosshair touch-none rounded-lg border border-white/25 bg-white/5"
      style={{ left: u(96), top: u(362), width: u(165), height: u(80) }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        tracking.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        const p = read(e)
        onDown(p.pitch, p.vowel)
      }}
      onPointerMove={(e) => {
        if (!tracking.current) return
        const p = read(e)
        onMove(p.pitch, p.vowel)
      }}
      onPointerUp={() => {
        if (!tracking.current) return
        tracking.current = false
        setAt(null)
        onUp()
      }}
      onPointerCancel={() => {
        if (!tracking.current) return
        tracking.current = false
        setAt(null)
        onUp()
      }}
    >
      {at && (
        <>
          <span className="absolute inset-x-0 h-px bg-white/60" style={{ top: `${at.y * 100}%` }} />
          <span
            className="absolute inset-y-0 w-px bg-white/60"
            style={{ left: `${at.x * 100}%` }}
          />
          <span
            className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80"
            style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
          />
        </>
      )}
    </div>
  )
}
