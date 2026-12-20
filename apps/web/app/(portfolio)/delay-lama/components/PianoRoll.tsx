"use client"

import { useRef } from "react"
import { isBlack, noteName } from "../lib/keys"
import {
  LOW_NOTE,
  MAX_BARS,
  type Pattern,
  placeNote,
  ROLL_ROWS,
  STEPS_PER_BAR,
  totalSteps,
} from "../lib/sequencer"

const CELL_W = 24
const ROW_H = 16
const LANE_H = 72

type Props = {
  pattern: Pattern
  onChange: (p: Pattern) => void
  /** Length in 16ths of a note placed by a click. */
  brushLength: number
  /** Vowel of a note placed by a click. */
  brushVowel: number
  /** Playhead position in 16ths, or null when stopped. */
  head: number | null
  onAudition: (note: number) => void
}

/**
 * A step sequencer's piano roll: 16ths across, two octaves up, one voice. A click on an empty
 * cell places a note, a click on a note removes it; the strip underneath sets each note's vowel.
 */
export function PianoRoll({
  pattern,
  onChange,
  brushLength,
  brushVowel,
  head,
  onAudition,
}: Readonly<Props>) {
  const steps = totalSteps(pattern)
  const width = steps * CELL_W
  const drag = useRef<{ index: number } | null>(null)

  const rowsTopDown = Array.from({ length: ROLL_ROWS }, (_, i) => LOW_NOTE + ROLL_ROWS - 1 - i)

  const cellAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const step = Math.min(steps - 1, Math.max(0, Math.floor((e.clientX - r.left) / CELL_W)))
    const row = Math.min(ROLL_ROWS - 1, Math.max(0, Math.floor((e.clientY - r.top) / ROW_H)))
    return { step, pitch: LOW_NOTE + ROLL_ROWS - 1 - row }
  }

  const click = (e: React.PointerEvent<HTMLDivElement>) => {
    const { step, pitch } = cellAt(e)
    const hit = pattern.notes.find(
      (n) => n.pitch === pitch && step >= n.step && step < n.step + n.length
    )
    if (hit) {
      onChange({ ...pattern, notes: pattern.notes.filter((n) => n !== hit) })
      return
    }
    const length = Math.min(brushLength, steps - step)
    onChange({
      ...pattern,
      notes: placeNote(pattern.notes, { step, length, pitch, vowel: brushVowel }),
    })
    onAudition(pitch)
  }

  const setVowel = (index: number, e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const vowel = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))
    onChange({
      ...pattern,
      notes: pattern.notes.map((n, i) => (i === index ? { ...n, vowel } : n)),
    })
  }

  const laneDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const step = Math.floor((e.clientX - r.left) / CELL_W)
    const index = pattern.notes.findIndex((n) => step >= n.step && step < n.step + n.length)
    if (index < 0) return
    drag.current = { index }
    e.currentTarget.setPointerCapture(e.pointerId)
    setVowel(index, e)
  }

  const grid = {
    width,
    backgroundImage: [
      // bar lines, beat lines, then the 16ths
      `linear-gradient(to right, var(--color-gc-ink) 1px, transparent 1px)`,
      `linear-gradient(to right, var(--color-gc-muted) 1px, transparent 1px)`,
      `linear-gradient(to right, var(--color-gc-surface-hover) 1px, transparent 1px)`,
    ].join(","),
    backgroundSize: `${STEPS_PER_BAR * CELL_W}px 100%, ${4 * CELL_W}px 100%, ${CELL_W}px 100%`,
  }

  return (
    <div className="flex overflow-hidden rounded-lg border border-gc-ink bg-gc-paper">
      <div className="shrink-0 border-gc-ink border-r bg-gc-page" aria-hidden="true">
        {rowsTopDown.map((n) => (
          <div
            key={n}
            className={`flex items-center justify-end px-2 font-mono text-[9px] ${
              isBlack(n) ? "bg-gc-surface text-gc-muted" : "text-gc-ink-soft"
            }`}
            style={{ height: ROW_H }}
          >
            {n % 12 === 0 || isBlack(n) ? noteName(n) : ""}
          </div>
        ))}
        <div
          className="flex items-center justify-end px-2 font-mono text-[9px] text-gc-muted"
          style={{ height: LANE_H }}
        >
          vowel
        </div>
      </div>

      <div className="min-w-0 flex-1 overflow-x-auto">
        <div className="relative" style={{ width }}>
          <div
            role="application"
            aria-label="Piano roll. Click a cell to place a note, click a note to remove it."
            className="relative cursor-pointer touch-none"
            style={{ ...grid, height: ROLL_ROWS * ROW_H }}
            onPointerDown={(e) => e.button === 0 && click(e)}
          >
            {rowsTopDown.map((n, i) =>
              isBlack(n) ? (
                <span
                  key={n}
                  className="pointer-events-none absolute inset-x-0 bg-gc-surface/60"
                  style={{ top: i * ROW_H, height: ROW_H }}
                />
              ) : null
            )}
            {pattern.notes.map((n) => (
              <span
                key={`${n.step}-${n.pitch}`}
                className="pointer-events-none absolute rounded-md border border-gc-ink bg-gc-heat-2"
                style={{
                  left: n.step * CELL_W,
                  width: n.length * CELL_W - 1,
                  top: (LOW_NOTE + ROLL_ROWS - 1 - n.pitch) * ROW_H,
                  height: ROW_H - 1,
                }}
              />
            ))}
          </div>

          <div
            role="application"
            aria-label="Vowel of each note. Drag up or down on a note."
            className="relative cursor-ns-resize touch-none border-gc-ink border-t"
            style={{ ...grid, height: LANE_H }}
            onPointerDown={(e) => e.button === 0 && laneDown(e)}
            onPointerMove={(e) => drag.current && setVowel(drag.current.index, e)}
            onPointerUp={() => {
              drag.current = null
            }}
            onPointerCancel={() => {
              drag.current = null
            }}
          >
            {pattern.notes.map((n) => (
              <span
                key={`${n.step}-${n.pitch}`}
                className="pointer-events-none absolute bottom-0 rounded-t-md bg-gc-blue"
                style={{
                  left: n.step * CELL_W,
                  width: n.length * CELL_W - 1,
                  height: Math.max(3, n.vowel * LANE_H),
                }}
              />
            ))}
          </div>

          {head !== null && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-gc-ink"
              style={{ left: head * CELL_W }}
            />
          )}
        </div>
      </div>
    </div>
  )
}

export const BAR_OPTIONS = Array.from({ length: MAX_BARS }, (_, i) => i + 1)
