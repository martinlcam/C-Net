"use client"

import { type PointerEvent as ReactPointerEvent, useRef, useState } from "react"
import {
  HIGH_NOTE,
  LOW_NOTE,
  MAX_BARS,
  MAX_BPM,
  MIN_BARS,
  MIN_BPM,
  noteName,
  type SongNote,
  STEPS_PER_BAR,
  totalSteps,
  vowelName,
} from "@/lib/delay-lama/song"
import { isDemo } from "../lib/demo-song"
import type { DelayLama } from "../lib/use-delay-lama"
import type { useSequencer } from "../lib/use-sequencer"
import { buttonDark, buttonLine, field, label } from "./SynthControls"

type Seq = ReturnType<typeof useSequencer>

const ROW_H = 16
const ROWS = HIGH_NOTE - LOW_NOTE + 1
const LANE_H = 72
const BLACK = new Set([1, 3, 6, 8, 10])
/** pixels at a note's right end that resize it rather than move it */
const EDGE = 6

type Drag =
  | { kind: "draw"; index: number; from: number }
  | { kind: "move"; index: number; grab: number }
  | { kind: "resize"; index: number }
  | { kind: "vowel"; index: number }

/*
 * A small piano roll for the monk: two octaves on a 16th grid over 1 to 4 bars. Press an empty
 * cell to draw a note and drag to lengthen it; drag a note to move it, its right end to resize
 * it; right-click, double-click or Delete removes it. Each note's bar in the lane below sets the
 * vowel it is sung on.
 */
export function PianoRoll({ lama, seq }: Readonly<{ lama: DelayLama; seq: Seq }>) {
  const { song, setSong } = seq
  const steps = totalSteps(song)
  const grid = useRef<HTMLDivElement>(null)
  const lane = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const preview = useRef<number | null>(null)

  const cellAt = (e: ReactPointerEvent, el: HTMLElement | null) => {
    const r = el?.getBoundingClientRect()
    if (!r) return { step: 0, note: LOW_NOTE, x: 0, y: 0 }
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    return {
      step: Math.min(steps - 1, Math.max(0, Math.floor((x / r.width) * steps))),
      note: Math.min(HIGH_NOTE, Math.max(LOW_NOTE, HIGH_NOTE - Math.floor(y / ROW_H))),
      x,
      y: y / r.height,
    }
  }

  const update = (index: number, patch: Partial<SongNote>) =>
    setSong((s) => ({ ...s, notes: s.notes.map((n, i) => (i === index ? { ...n, ...patch } : n)) }))

  const remove = (index: number) => {
    setSong((s) => ({ ...s, notes: s.notes.filter((_, i) => i !== index) }))
    setSelected(null)
  }

  const sing = (note: number) => {
    if (seq.playing) return
    if (preview.current !== null) lama.noteOff(preview.current)
    preview.current = note
    lama.noteOn(note)
  }
  const hush = () => {
    if (preview.current !== null) lama.noteOff(preview.current)
    preview.current = null
  }

  const onGridDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const c = cellAt(e, grid.current)
    e.currentTarget.setPointerCapture(e.pointerId)
    const hit = song.notes.findIndex(
      (n) => n.note === c.note && c.step >= n.step && c.step < n.step + n.length
    )
    if (hit >= 0) {
      const n = song.notes[hit]
      const r = grid.current?.getBoundingClientRect()
      const endX = r ? ((n.step + n.length) / steps) * r.width : 0
      setSelected(hit)
      drag.current =
        endX - c.x <= EDGE
          ? { kind: "resize", index: hit }
          : { kind: "move", index: hit, grab: c.step - n.step }
      sing(n.note)
      return
    }
    const fresh: SongNote = { step: c.step, length: 2, note: c.note, vowel: lama.vowel }
    // a note drawn over another's start would hide it: lengths stop before the next note
    const notes = [...song.notes, fresh].sort((a, b) => a.step - b.step || a.note - b.note)
    setSong({ ...song, notes })
    const index = notes.indexOf(fresh)
    setSelected(index)
    drag.current = { kind: "draw", index, from: c.step }
    sing(c.note)
  }

  const onGridMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const c = cellAt(e, grid.current)
    const n = song.notes[d.index]
    if (!n) return
    if (d.kind === "draw" || d.kind === "resize") {
      const length = Math.max(1, c.step - n.step + 1)
      if (length !== n.length) update(d.index, { length })
    } else if (d.kind === "move") {
      const step = Math.min(steps - n.length, Math.max(0, c.step - d.grab))
      if (step !== n.step || c.note !== n.note) {
        const moved = { ...n, step, note: c.note }
        const notes = song.notes.map((x, i) => (i === d.index ? moved : x))
        notes.sort((a, b) => a.step - b.step || a.note - b.note)
        setSong({ ...song, notes })
        const index = notes.indexOf(moved)
        drag.current = { ...d, index }
        setSelected(index)
        if (c.note !== n.note) sing(c.note)
      }
    }
  }

  const onUp = () => {
    drag.current = null
    hush()
  }

  const onLaneDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const c = cellAt(e, lane.current)
    // the note sounding at that step, the highest when two overlap
    const index = song.notes.reduce(
      (best, n, i) =>
        c.step >= n.step &&
        c.step < n.step + n.length &&
        (best < 0 || n.note > song.notes[best].note)
          ? i
          : best,
      -1
    )
    if (index < 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { kind: "vowel", index }
    setSelected(index)
    update(index, { vowel: Math.min(1, Math.max(0, 1 - c.y)) })
  }
  const onLaneMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (d?.kind !== "vowel") return
    const c = cellAt(e, lane.current)
    update(d.index, { vowel: Math.min(1, Math.max(0, 1 - c.y)) })
  }

  const columns = (alpha: string, every: number) =>
    `repeating-linear-gradient(to right, ${alpha} 0 1px, transparent 1px calc(100% / ${steps / every}))`

  const sel = selected !== null ? song.notes[selected] : undefined

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <button
          type="button"
          data-testid="seq-play"
          className={buttonDark}
          onClick={() => (seq.playing ? seq.stop() : void seq.play())}
        >
          {seq.playing ? "Stop" : "Play"}
        </button>
        <button
          type="button"
          aria-pressed={seq.loop}
          className={`${buttonLine} ${seq.loop ? "border-gc-ink bg-gc-surface" : ""}`}
          onClick={() => seq.setLoop(!seq.loop)}
        >
          Loop {seq.loop ? "on" : "off"}
        </button>
        <label className="flex flex-col gap-1.5">
          <span className={label}>Tempo</span>
          <input
            type="number"
            min={MIN_BPM}
            max={MAX_BPM}
            value={song.bpm}
            onChange={(e) => {
              const bpm = Number(e.target.value)
              if (bpm >= MIN_BPM && bpm <= MAX_BPM) setSong({ ...song, bpm })
            }}
            className={`${field} w-20 font-mono`}
            aria-label="Tempo in beats per minute"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={label}>Bars</span>
          <select
            value={song.bars}
            onChange={(e) => setSong({ ...song, bars: Number(e.target.value) })}
            className={field}
          >
            {Array.from({ length: MAX_BARS - MIN_BARS + 1 }, (_, i) => i + MIN_BARS).map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" data-testid="seq-save" className={buttonLine} onClick={seq.save}>
            Save
          </button>
          <button type="button" data-testid="seq-load" className={buttonLine} onClick={seq.load}>
            Load
          </button>
          <button
            type="button"
            data-testid="seq-demo"
            className={buttonLine}
            onClick={() => {
              seq.loadDemo()
              setSelected(null)
            }}
          >
            Load demo
          </button>
          <button
            type="button"
            className={buttonLine}
            onClick={() => {
              setSong({ ...song, notes: [] })
              setSelected(null)
            }}
          >
            Clear
          </button>
          <button
            type="button"
            data-testid="seq-export"
            className={buttonDark}
            disabled={seq.exporting}
            onClick={() => void seq.exportWav()}
          >
            Export WAV
          </button>
        </div>
      </div>

      {isDemo(song) && (
        <p data-testid="seq-demo-caption" className="-mb-2 text-gc-muted text-xs">
          Demo pattern, after Freaks (2014)
        </p>
      )}

      <div
        className="overflow-x-auto rounded-lg border border-gc-surface-hover bg-gc-paper"
        // keys pressed here edit the roll and must not also sing
        onKeyDownCapture={(e) => {
          if ((e.key === "Delete" || e.key === "Backspace") && selected !== null) {
            e.preventDefault()
            e.stopPropagation()
            remove(selected)
          }
        }}
      >
        <div className="grid min-w-[640px] grid-cols-[44px_1fr]">
          <div aria-hidden="true">
            {Array.from({ length: ROWS }, (_, r) => {
              const note = HIGH_NOTE - r
              return (
                <div
                  key={note}
                  className={`flex items-center justify-end border-gc-surface-hover border-r pr-1.5 font-mono text-[9px] ${BLACK.has(note % 12) ? "bg-gc-surface text-gc-muted" : "text-gc-ink-soft"}`}
                  style={{ height: ROW_H }}
                >
                  {note % 12 === 0 || note === HIGH_NOTE ? noteName(note) : ""}
                </div>
              )
            })}
            <div
              className="flex items-center justify-end border-gc-surface-hover border-t border-r pr-1.5 font-mono text-[9px] text-gc-muted"
              style={{ height: LANE_H }}
            >
              vowel
            </div>
          </div>

          <div>
            <div
              ref={grid}
              role="application"
              aria-label="Piano roll"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: focus lets Delete remove a note
              tabIndex={0}
              data-testid="seq-grid"
              className="relative cursor-cell touch-none outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--color-gc-blue)]"
              style={{
                height: ROWS * ROW_H,
                backgroundImage: [
                  columns("rgb(22 22 22 / 0.45)", STEPS_PER_BAR),
                  columns("rgb(22 22 22 / 0.18)", 4),
                  columns("rgb(22 22 22 / 0.06)", 1),
                  `linear-gradient(to bottom, ${Array.from({ length: ROWS }, (_, r) => {
                    const c = BLACK.has((HIGH_NOTE - r) % 12)
                      ? "var(--color-gc-surface)"
                      : "transparent"
                    return `${c} ${r * ROW_H}px ${(r + 1) * ROW_H}px`
                  }).join(", ")})`,
                ].join(", "),
              }}
              onPointerDown={onGridDown}
              onPointerMove={onGridMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onDoubleClick={(e) => {
                const c = cellAt(e as unknown as ReactPointerEvent, grid.current)
                const hit = song.notes.findIndex(
                  (n) => n.note === c.note && c.step >= n.step && c.step < n.step + n.length
                )
                if (hit >= 0) remove(hit)
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                const c = cellAt(e as unknown as ReactPointerEvent, grid.current)
                const hit = song.notes.findIndex(
                  (n) => n.note === c.note && c.step >= n.step && c.step < n.step + n.length
                )
                if (hit >= 0) remove(hit)
              }}
            >
              {song.notes.map((n, i) => (
                <div
                  key={`${n.step}-${n.note}`}
                  data-testid="seq-note"
                  className={`pointer-events-none absolute rounded-sm border ${i === selected ? "border-gc-ink bg-gc-blue" : "border-gc-ink/60 bg-gc-violet"}`}
                  style={{
                    left: `${(n.step / steps) * 100}%`,
                    width: `${(n.length / steps) * 100}%`,
                    top: (HIGH_NOTE - n.note) * ROW_H + 1,
                    height: ROW_H - 2,
                  }}
                >
                  <span className="absolute top-0 left-1 font-mono text-[9px] text-gc-ink leading-[13px]">
                    {vowelName(n.vowel)}
                  </span>
                </div>
              ))}
              {seq.step !== null && (
                <span
                  data-testid="seq-playhead"
                  className="pointer-events-none absolute top-0 h-full bg-gc-ink/10"
                  style={{ left: `${(seq.step / steps) * 100}%`, width: `${100 / steps}%` }}
                />
              )}
            </div>

            <div
              ref={lane}
              title="Drag a note's bar up or down to change its vowel"
              className="relative touch-none border-gc-surface-hover border-t"
              style={{
                height: LANE_H,
                backgroundImage: [
                  columns("rgb(22 22 22 / 0.45)", STEPS_PER_BAR),
                  columns("rgb(22 22 22 / 0.12)", 4),
                ].join(", "),
              }}
              onPointerDown={onLaneDown}
              onPointerMove={onLaneMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              {song.notes.map((n, i) => (
                <span
                  key={`${n.step}-${n.note}`}
                  className={`pointer-events-none absolute bottom-0 rounded-t-sm ${i === selected ? "bg-gc-blue" : "bg-gc-violet"}`}
                  style={{
                    left: `calc(${(n.step / steps) * 100}% + 1px)`,
                    width: `max(3px, calc(${(1 / steps) * 100}% - 2px))`,
                    height: `${Math.max(2, n.vowel * 100)}%`,
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono text-gc-muted text-xs">
        <span>
          {sel
            ? `${noteName(sel.note)}, ${sel.length}/16 at step ${sel.step + 1}, vowel ${vowelName(sel.vowel)} (${sel.vowel.toFixed(2)})`
            : "Press the grid to draw a note; the lane under it sets each note's vowel."}
        </span>
        <span data-testid="seq-status" aria-live="polite">
          {seq.status}
        </span>
      </div>
    </div>
  )
}
