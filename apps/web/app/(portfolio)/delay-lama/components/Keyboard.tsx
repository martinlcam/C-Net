"use client"

import { useRef } from "react"
import { useMonk } from "../lib/audio/MonkContext"
import { isBlack, noteName } from "../lib/keys"

const FIRST = 48 // C3
const COUNT = 25 // two octaves and the C above

const NOTES = Array.from({ length: COUNT }, (_, i) => FIRST + i)
const WHITE = NOTES.filter((n) => !isBlack(n))

/** Two octaves of keys on screen; the lit ones are those sounding from any input. */
export function Keyboard() {
  const monk = useMonk()
  const down = useRef(new Map<number, number>())
  const live = monk.status === "on"

  const press = (note: number, pointer: number) => {
    if (!live || down.current.has(pointer)) return
    down.current.set(pointer, note)
    monk.noteOn(note)
  }
  const release = (pointer: number) => {
    const note = down.current.get(pointer)
    if (note === undefined) return
    down.current.delete(pointer)
    monk.noteOff(note)
  }

  const key = (note: number) => {
    const black = isBlack(note)
    const whiteIndex = WHITE.filter((n) => n < note).length
    const lit = monk.heldNotes.has(note)
    const w = 100 / WHITE.length
    return (
      <button
        key={note}
        type="button"
        disabled={!live}
        aria-label={noteName(note)}
        aria-pressed={lit}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          press(note, e.pointerId)
        }}
        onPointerUp={(e) => release(e.pointerId)}
        onPointerCancel={(e) => release(e.pointerId)}
        className={`absolute rounded-b-lg border border-gc-ink outline-none transition-colors duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)] disabled:cursor-not-allowed ${
          black
            ? `z-10 h-[60%] ${lit ? "bg-gc-heat-2" : "bg-gc-ink"}`
            : `h-full ${lit ? "bg-gc-heat-2" : "bg-gc-paper"}`
        }`}
        style={
          black
            ? { left: `${whiteIndex * w - w * 0.3}%`, width: `${w * 0.6}%` }
            : { left: `${whiteIndex * w}%`, width: `${w}%` }
        }
      />
    )
  }

  return (
    <fieldset
      className="relative m-0 h-32 w-full min-w-0 touch-none select-none border-0 p-0"
      aria-label="Piano keys, C3 to C5"
    >
      {NOTES.filter((n) => !isBlack(n)).map(key)}
      {NOTES.filter(isBlack).map(key)}
    </fieldset>
  )
}
