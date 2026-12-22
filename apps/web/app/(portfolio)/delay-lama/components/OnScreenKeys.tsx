"use client"

import { useEffect, useRef, useState } from "react"
import { noteName } from "@/lib/delay-lama/song"
import type { DelayLama } from "../lib/use-delay-lama"

const BLACK = new Set([1, 3, 6, 8, 10])

/* A white key is drawn this many times taller than it is wide, as on a piano (about 23 by
   105 mm a key), and never wider than MAX_WHITE: a wide screen shows more octaves, not wider
   keys. An octave is only added while each white key keeps at least MIN_WHITE. */
const KEY_RATIO = 4.6
const MAX_WHITE = 46
const MIN_WHITE = 36
const MIN_OCTAVES = 2
/** a phone too narrow for two octaves at MIN_WHITE gets one, with keys a finger can hit */
const PHONE_OCTAVES = 1
const PHONE_WIDTH = 2 * 7 * MIN_WHITE
const MAX_OCTAVES = 5
/** the highest C the keys reach: C9 */
const TOP_NOTE = 120

export function octavesFor(width: number): number {
  if (width > 0 && width < PHONE_WIDTH) return PHONE_OCTAVES
  const fit = Math.floor((width / MIN_WHITE - 1) / 7)
  return Math.min(MAX_OCTAVES, Math.max(MIN_OCTAVES, fit))
}

/*
 * Keys from the octave chosen, as many octaves as the width holds, played with a pointer. A
 * press slides to the key under it, as the monk would glide, and lifting lets go. Each finger is
 * followed on its own, so a second one can join while the first holds its key.
 */
export function OnScreenKeys({ lama }: Readonly<{ lama: DelayLama }>) {
  const box = useRef<HTMLDivElement>(null)
  const [octaves, setOctaves] = useState(MIN_OCTAVES)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setOctaves(octavesFor(el.clientWidth))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // the high octaves shift down rather than run past C9
  const base = Math.min((lama.octave + 1) * 12, TOP_NOTE - octaves * 12)
  const notes = Array.from({ length: octaves * 12 + 1 }, (_, i) => base + i)
  const whites = notes.filter((n) => !BLACK.has(n % 12))
  /** the key each pointer holds, by its id */
  const down = useRef(new Map<number, number>())
  const heldByOther = (note: number, id: number) =>
    [...down.current].some(([p, n]) => p !== id && n === note)

  const press = (id: number, note: number) => {
    const prev = down.current.get(id)
    if (prev === note) return
    down.current.set(id, note)
    if (!heldByOther(note, id)) lama.noteOn(note)
    if (prev !== undefined && !heldByOther(prev, id)) lama.noteOff(prev)
  }
  const release = (e: React.PointerEvent) => {
    const note = down.current.get(e.pointerId)
    if (note === undefined) return
    down.current.delete(e.pointerId)
    if (!heldByOther(note, e.pointerId)) lama.noteOff(note)
  }
  const noteAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null
    const n = el?.dataset.note
    return n ? Number(n) : null
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <OctaveButton
            label="Octave down"
            onClick={() => lama.setOctave(Math.max(1, lama.octave - 1))}
            text="−"
          />
          <span className="min-w-20 text-center font-mono text-gc-ink-soft text-xs">
            {noteName(base)} to {noteName(base + octaves * 12)}
          </span>
          <OctaveButton
            label="Octave up"
            onClick={() => lama.setOctave(Math.min(7, lama.octave + 1))}
            text="+"
          />
        </div>
        <p className="hidden font-mono text-[11px] text-gc-muted sm:block">
          Keys Z to M and Q to I play; [ and ] change octave
        </p>
      </div>
      {/* the height is on a box inside the fieldset: a fieldset's content box gives its children
          no height to take a percentage of, which left the keys a 23px strip over an empty box */}
      <fieldset
        aria-label="Keyboard"
        className="m-0 min-w-0 border-0 p-0 touch-none select-none [-webkit-touch-callout:none]"
        onContextMenu={(e) => e.preventDefault()}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onPointerMove={(e) => {
          if (!down.current.has(e.pointerId)) return
          const n = noteAt(e.clientX, e.clientY)
          if (n !== null) press(e.pointerId, n)
        }}
      >
        <div ref={box} className="w-full">
          {/* the width is capped and the height follows it, so the keys keep their shape */}
          <div
            className="relative isolate mx-auto"
            style={{
              width: `min(100%, ${whites.length * MAX_WHITE}px)`,
              aspectRatio: `${whites.length} / ${KEY_RATIO}`,
            }}
          >
            <div className="flex h-full">
              {whites.map((n) => (
                <Key key={n} note={n} lama={lama} onPress={press} white />
              ))}
            </div>
            {notes
              .filter((n) => BLACK.has(n % 12))
              .map((n) => {
                // a black key straddles the line between the white key below it and the next one
                const i = whites.filter((w) => w < n).length
                const step = 100 / whites.length
                return (
                  <div
                    key={n}
                    className="pointer-events-none absolute top-0 z-10 h-[60%]"
                    style={{
                      left: `${i * step - step * 0.3}%`,
                      width: `${step * 0.6}%`,
                    }}
                  >
                    <Key note={n} lama={lama} onPress={press} />
                  </div>
                )
              })}
          </div>
        </div>
      </fieldset>
    </div>
  )
}

function Key({
  note,
  lama,
  onPress,
  white = false,
}: Readonly<{
  note: number
  lama: DelayLama
  onPress: (pointer: number, n: number) => void
  white?: boolean
}>) {
  const on = lama.held.has(note)
  return (
    <button
      type="button"
      tabIndex={-1}
      data-note={note}
      aria-label={noteName(note)}
      aria-pressed={on}
      onPointerDown={(e) => {
        // a touch captures its first key; let it go so sliding across reaches the others
        e.currentTarget.releasePointerCapture(e.pointerId)
        onPress(e.pointerId, note)
      }}
      className={
        white
          ? `pointer-events-auto relative -ml-px flex h-full min-w-0 flex-1 items-end justify-center rounded-b-md border border-gc-ink pb-1.5 font-mono text-[10px] text-gc-muted transition-colors duration-150 ease-snap first:ml-0 ${on ? "bg-gc-blue" : "bg-gc-paper hover:bg-gc-surface"}`
          : `pointer-events-auto block h-full w-full rounded-b-md border border-gc-ink transition-colors duration-150 ease-snap ${on ? "bg-gc-blue" : "bg-gc-ink hover:bg-gc-ink-soft"}`
      }
    >
      {white && note % 12 === 0 ? noteName(note) : null}
    </button>
  )
}

function OctaveButton({
  label,
  onClick,
  text,
}: Readonly<{ label: string; onClick: () => void; text: string }>) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="size-8 touch-manipulation rounded-lg border pointer-coarse:size-11 border-gc-surface-hover text-gc-ink outline-none transition-colors duration-150 ease-snap hover:border-gc-ink focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]"
    >
      {text}
    </button>
  )
}
