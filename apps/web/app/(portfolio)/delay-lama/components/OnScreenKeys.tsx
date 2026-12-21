"use client"

import { useRef } from "react"
import { noteName } from "@/lib/delay-lama/song"
import type { DelayLama } from "../lib/use-delay-lama"

const BLACK = new Set([1, 3, 6, 8, 10])

/*
 * Two octaves of keys from the octave chosen, played with a pointer. A press slides to the key
 * under it, as the monk would glide, and lifting lets go.
 */
export function OnScreenKeys({ lama }: Readonly<{ lama: DelayLama }>) {
  const base = (lama.octave + 1) * 12
  const notes = Array.from({ length: 25 }, (_, i) => base + i)
  const whites = notes.filter((n) => !BLACK.has(n % 12))
  const down = useRef<number | null>(null)

  const press = (note: number) => {
    if (down.current === note) return
    const prev = down.current
    down.current = note
    lama.noteOn(note)
    if (prev !== null) lama.noteOff(prev)
  }
  const release = () => {
    if (down.current !== null) lama.noteOff(down.current)
    down.current = null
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
            {noteName(base)} to {noteName(base + 24)}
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
      <fieldset
        aria-label="Keyboard"
        className="relative m-0 h-28 min-w-0 border-0 p-0 touch-none select-none"
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onPointerMove={(e) => {
          if (down.current === null) return
          const n = noteAt(e.clientX, e.clientY)
          if (n !== null) press(n)
        }}
      >
        <div className="flex h-full gap-px">
          {whites.map((n) => (
            <Key key={n} note={n} lama={lama} onPress={press} white />
          ))}
        </div>
        {notes
          .filter((n) => BLACK.has(n % 12))
          .map((n) => {
            const i = whites.filter((w) => w < n).length
            return (
              <div
                key={n}
                className="pointer-events-none absolute top-0 h-[60%]"
                style={{
                  left: `calc(${(i / whites.length) * 100}% - ${100 / whites.length / 3}%)`,
                  width: `${(100 / whites.length) * 0.66}%`,
                }}
              >
                <Key note={n} lama={lama} onPress={press} />
              </div>
            )
          })}
      </fieldset>
    </div>
  )
}

function Key({
  note,
  lama,
  onPress,
  white = false,
}: Readonly<{ note: number; lama: DelayLama; onPress: (n: number) => void; white?: boolean }>) {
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
        onPress(note)
      }}
      className={
        white
          ? `pointer-events-auto relative flex flex-1 items-end justify-center rounded-b-md border border-gc-surface-hover pb-1.5 font-mono text-[10px] text-gc-muted transition-colors duration-150 ease-snap ${on ? "bg-gc-blue" : "bg-gc-paper hover:bg-gc-surface"}`
          : `pointer-events-auto h-full w-full rounded-b-md transition-colors duration-150 ease-snap ${on ? "bg-gc-blue" : "bg-gc-ink hover:bg-gc-ink-soft"}`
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
      className="size-8 rounded-lg border border-gc-surface-hover text-gc-ink outline-none transition-colors duration-150 ease-snap hover:border-gc-ink focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]"
    >
      {text}
    </button>
  )
}
