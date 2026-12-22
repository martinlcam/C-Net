"use client"

import { type PointerEvent as ReactPointerEvent, useRef, useState } from "react"
import {
  BASS_HIGH,
  BASS_LOW,
  type BassLane,
  type BassNote,
  DEFAULT_BASS_LEVEL,
  DEFAULT_KICK_LEVEL,
  HIGH_NOTE,
  type KickLane,
  LOW_NOTE,
  MAX_BARS,
  MAX_BPM,
  MIN_BARS,
  MIN_BPM,
  noteName,
  type Song,
  type SongNote,
  STEPS_PER_BAR,
  totalSteps,
  vowelName,
} from "@/lib/delay-lama/song"
import { isDemo } from "../lib/demo-song"
import type { DelayLama } from "../lib/use-delay-lama"
import { useCoarse } from "../lib/use-media"
import { useScrollSafeRange } from "../lib/use-scroll-safe-range"
import type { useSequencer } from "../lib/use-sequencer"

type Seq = ReturnType<typeof useSequencer>

const ROW_H = 16
const RULER_H = 18
const KEYS_W = 52
const ROWS = HIGH_NOTE - LOW_NOTE + 1
const LANE_H = 72
/* the backing lanes: a header bar each, the kick's one row of 16ths, the bass's compact rows */
const HEAD_H = 20
const KICK_H = 22
const BASS_ROW_H = 8
const BASS_ROWS = BASS_HIGH - BASS_LOW + 1
const BLACK = new Set([1, 3, 6, 8, 10])
/** pixels at a note's right end that resize it rather than move it */
const EDGE = 6

/* The roll's sizes for a mouse, and for a finger: taller rows, lanes and headers, wider steps.
   The ruler grows too: it is where a finger scrolls the roll sideways, and a thin one loses the
   touch to the grid under it */
type Dims = {
  ruler: number
  row: number
  head: number
  kick: number
  bassRow: number
  lane: number
  edge: number
}
const MOUSE: Dims = {
  ruler: RULER_H,
  row: ROW_H,
  head: HEAD_H,
  kick: KICK_H,
  bassRow: BASS_ROW_H,
  lane: LANE_H,
  edge: EDGE,
}
const TOUCH: Dims = { ruler: 32, row: 22, head: 44, kick: 36, bassRow: 14, lane: 88, edge: 12 }
/** a 16th's width under a finger; the roll scrolls sideways in its window to fit them */
const TOUCH_STEP_W = 22
/** holding a note this long without moving deletes it, as a right-click does */
const HOLD_MS = 500
/** how far a held finger may wander, in pixels, and still be holding */
const HOLD_SLOP = 8

type Drag =
  | { kind: "draw"; index: number; from: number }
  | { kind: "move"; index: number; grab: number }
  | { kind: "resize"; index: number }
  | { kind: "vowel"; index: number }

type BassDrag =
  | { kind: "draw"; index: number }
  | { kind: "move"; index: number; grab: number }
  | { kind: "resize"; index: number }

const kickLane = (s: Song): KickLane => s.kick ?? { steps: [], level: DEFAULT_KICK_LEVEL }
const bassLane = (s: Song): BassLane => s.bass ?? { notes: [], level: DEFAULT_BASS_LEVEL }

/** a colour per vowel, u to i, so a line's vowels read at a glance */
const VOWEL_COLOURS = ["#5b8def", "#38c2b0", "#7fcf4e", "#efb23a", "#ec6a7c"]
const vowelColour = (v: number) => VOWEL_COLOURS[Math.round(Math.min(1, Math.max(0, v)) * 4)]

/*
 * The roll is its own window in a desktop DAW's manner rather than the site's: dark grey, a
 * system UI font, small bevelled toolbar buttons. These are its colours and controls.
 */
const SYSTEM_FONT = 'system-ui, -apple-system, "Segoe UI", Tahoma, Geneva, Verdana, sans-serif'
const tool =
  "inline-flex h-6 touch-manipulation pointer-coarse:h-10 pointer-coarse:px-3 pointer-coarse:text-[13px] items-center gap-1 rounded-md border border-[#141516] bg-gradient-to-b from-[#4a4d53] to-[#393b40] px-2 text-[#e4e4e4] shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] transition-colors duration-150 ease-snap hover:from-[#565a61] hover:to-[#43464b] active:from-[#2e3034] active:to-[#36383c] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#f5d142] focus-visible:outline-offset-1"
const toolOn = "from-[#2f5f3a] to-[#244a2d] text-[#9dff9d] hover:from-[#356b41] hover:to-[#2a5434]"
const readout =
  "h-6 pointer-coarse:h-10 pointer-coarse:text-base rounded-md border border-[#0c0c0c] bg-[#121314] px-1.5 font-mono text-[#7dff9a] shadow-[inset_0_1px_2px_rgb(0_0_0/0.6)] outline-none focus-visible:outline-2 focus-visible:outline-[#f5d142]"
const sep =
  "pointer-coarse:hidden mx-1 h-5 w-px bg-[#1a1b1d] shadow-[1px_0_0_rgb(255_255_255/0.08)]"
/* the toolbar's groups: nothing to a mouse, rows that wrap whole under a finger. On a phone each
   group is a row of its own, its buttons sharing the width, so the bar wraps into even rows */
const group =
  "contents pointer-coarse:flex pointer-coarse:flex-wrap pointer-coarse:items-center pointer-coarse:gap-1.5 pointer-coarse:max-sm:w-full"
const fill = "justify-center pointer-coarse:max-sm:flex-1"
const fileGrid = `${group} pointer-coarse:max-sm:grid pointer-coarse:max-sm:grid-cols-6`
const third = `${tool} justify-center pointer-coarse:max-sm:col-span-2`
const half = `${tool} justify-center pointer-coarse:max-sm:col-span-3`

/* A lane's name and its mute toggle, in the keys' column. */
function LaneHead({
  name,
  muted,
  onMute,
  height,
}: Readonly<{ name: string; muted: boolean; onMute: () => void; height: number }>) {
  return (
    <div
      className="flex items-center justify-between border-[#141516] border-t bg-gradient-to-b from-[#3f4247] to-[#35373c] px-1"
      style={{ height }}
    >
      <span className="font-semibold text-[#d6d6d6] text-[10px] pointer-coarse:text-[11px]">
        {name}
      </span>
      <button
        type="button"
        aria-pressed={muted}
        aria-label={`Mute ${name.toLowerCase()}`}
        data-testid={`seq-mute-${name.toLowerCase()}`}
        title={muted ? `Unmute the ${name.toLowerCase()}` : `Mute the ${name.toLowerCase()}`}
        className={`grid h-[14px] w-[16px] flex-none touch-manipulation place-items-center pointer-coarse:h-10 pointer-coarse:w-10 pointer-coarse:text-[12px] rounded-md border border-[#141516] font-bold text-[9px] leading-none shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] transition-colors duration-150 ease-snap focus-visible:outline-2 focus-visible:outline-[#f5d142] ${muted ? "bg-[#d9a23a] text-[#1b1b1b]" : "bg-[#4a4d53] text-[#c9cbd0] hover:bg-[#565a61]"}`}
        onClick={onMute}
      >
        M
      </button>
    </div>
  )
}

/* how far a pump takes the bass down at its bottom, as the header shows it */
const pumpLabel = (v: number) =>
  v > 0 ? `${Math.round(20 * Math.log10(1 - Math.min(v, 0.99)))} dB` : "off"

/* A lane's level, and for the bass its pump, in its header bar over the grid. */
function LaneLevel({
  name,
  level,
  onLevel,
  pump,
  onPump,
  height,
}: Readonly<{
  name: string
  height: number
  level: number
  onLevel: (v: number) => void
  pump?: number
  onPump?: (v: number) => void
}>) {
  const levelRange = useScrollSafeRange(onLevel)
  const pumpRange = useScrollSafeRange((v) => onPump?.(v))
  return (
    <div
      className="flex items-center gap-1.5 border-[#141516] border-t bg-gradient-to-b from-[#3f4247] to-[#35373c] px-2 text-[#a9acb2] text-[10px] pointer-coarse:text-[11px]"
      style={{ height }}
    >
      <label className="flex items-center gap-1.5">
        Level
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={level}
          aria-label={`${name} level`}
          data-testid={`seq-level-${name.toLowerCase()}`}
          {...levelRange}
          className="h-3 w-16 touch-pan-y accent-[#7dff9a] sm:w-24 pointer-coarse:h-8 pointer-coarse:w-24"
        />
      </label>
      <span className="w-8 font-mono text-[#7dff9a]">{Math.round(level * 100)}%</span>
      {onPump && (
        <>
          <label
            className="ml-2 flex items-center gap-1.5"
            title="Duck the bass on every kick step, as a sidechain would"
          >
            Pump
            <input
              type="range"
              min={0}
              max={0.97}
              step={0.01}
              value={pump ?? 0}
              aria-label={`${name} pump`}
              data-testid={`seq-pump-${name.toLowerCase()}`}
              {...pumpRange}
              className="h-3 w-16 touch-pan-y accent-[#7dff9a] sm:w-24 pointer-coarse:h-8 pointer-coarse:w-24"
            />
          </label>
          <span className="w-10 font-mono text-[#7dff9a]">{pumpLabel(pump ?? 0)}</span>
        </>
      )}
    </div>
  )
}

/*
 * A small piano roll for the monk: two octaves on a 16th grid over 1 to 4 bars. Press an empty
 * cell to draw a note and drag to lengthen it; drag a note to move it, its right end to resize
 * it; right-click, double-click or Delete removes it. Each note's bar in the lane below sets the
 * vowel it is sung on. Under him, a kick lane (press or drag along it to set and clear its 16ths)
 * and a bass lane drawn like his notes, each with a mute and a level. The bass has a pump too,
 * which ducks it on every kick step.
 */
export function PianoRoll({ lama, seq }: Readonly<{ lama: DelayLama; seq: Seq }>) {
  const { song, setSong } = seq
  const steps = totalSteps(song)
  const grid = useRef<HTMLDivElement>(null)
  const lane = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const preview = useRef<number | null>(null)
  const kickRow = useRef<HTMLDivElement>(null)
  const bassGrid = useRef<HTMLDivElement>(null)
  const kickPaint = useRef<boolean | null>(null)
  const bassDrag = useRef<BassDrag | null>(null)
  const kick = kickLane(song)
  const bass = bassLane(song)
  const coarse = useCoarse()
  const d = coarse ? TOUCH : MOUSE
  // wide enough for a lane's name beside a mute a finger can hit
  const keysW = coarse ? 76 : KEYS_W
  /** the bass note a finger picked, so the Delete button can take it; a mouse picks none */
  const [bassSel, setBassSel] = useState<number | null>(null)
  /** which lane the Delete button deletes from: the one touched last */
  const [lastLane, setLastLane] = useState<"monk" | "bass">("monk")
  /** what pressed last: a touch's long-press fires contextmenu too, which must not delete twice */
  const pointer = useRef("mouse")
  const hold = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null)

  const cancelHold = () => {
    if (hold.current) clearTimeout(hold.current.timer)
    hold.current = null
  }
  /* a finger held still on a note deletes it, since a phone has no right-click or Delete key */
  const holdToDelete = (e: ReactPointerEvent, del: () => void) => {
    cancelHold()
    if (e.pointerType === "mouse") return
    const timer = setTimeout(() => {
      hold.current = null
      del()
      navigator.vibrate?.(15)
    }, HOLD_MS)
    hold.current = { timer, x: e.clientX, y: e.clientY }
  }
  const wandered = (e: ReactPointerEvent) => {
    const h = hold.current
    if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > HOLD_SLOP) cancelHold()
  }

  const cellAt = (e: ReactPointerEvent, el: HTMLElement | null) => {
    const r = el?.getBoundingClientRect()
    if (!r) return { step: 0, note: LOW_NOTE, x: 0, y: 0 }
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    return {
      step: Math.min(steps - 1, Math.max(0, Math.floor((x / r.width) * steps))),
      note: Math.min(HIGH_NOTE, Math.max(LOW_NOTE, HIGH_NOTE - Math.floor(y / d.row))),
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
    pointer.current = e.pointerType
    if (e.button !== 0) return
    const c = cellAt(e, grid.current)
    e.currentTarget.setPointerCapture(e.pointerId)
    setLastLane("monk")
    const hit = song.notes.findIndex(
      (n) => n.note === c.note && c.step >= n.step && c.step < n.step + n.length
    )
    if (hit >= 0) {
      const n = song.notes[hit]
      const r = grid.current?.getBoundingClientRect()
      const endX = r ? ((n.step + n.length) / steps) * r.width : 0
      setSelected(hit)
      drag.current =
        endX - c.x <= d.edge
          ? { kind: "resize", index: hit }
          : { kind: "move", index: hit, grab: c.step - n.step }
      sing(n.note)
      holdToDelete(e, () => {
        drag.current = null
        hush()
        remove(hit)
      })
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
    wandered(e)
    const g = drag.current
    if (!g) return
    const c = cellAt(e, grid.current)
    const n = song.notes[g.index]
    if (!n) return
    if (g.kind === "draw" || g.kind === "resize") {
      const length = Math.max(1, c.step - n.step + 1)
      if (length !== n.length) update(g.index, { length })
    } else if (g.kind === "move") {
      const step = Math.min(steps - n.length, Math.max(0, c.step - g.grab))
      if (step !== n.step || c.note !== n.note) {
        const moved = { ...n, step, note: c.note }
        const notes = song.notes.map((x, i) => (i === g.index ? moved : x))
        notes.sort((a, b) => a.step - b.step || a.note - b.note)
        setSong({ ...song, notes })
        const index = notes.indexOf(moved)
        drag.current = { ...g, index }
        setSelected(index)
        if (c.note !== n.note) sing(c.note)
      }
    }
  }

  const onUp = () => {
    cancelHold()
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
    const g = drag.current
    if (g?.kind !== "vowel") return
    const c = cellAt(e, lane.current)
    update(g.index, { vowel: Math.min(1, Math.max(0, 1 - c.y)) })
  }

  const setKick = (patch: Partial<KickLane>) =>
    setSong((s) => ({ ...s, kick: { ...kickLane(s), ...patch } }))
  const setBass = (patch: Partial<BassLane>) =>
    setSong((s) => ({ ...s, bass: { ...bassLane(s), ...patch } }))

  const paintKick = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = kickRow.current?.getBoundingClientRect()
    if (!r || kickPaint.current === null) return
    const step = Math.min(
      steps - 1,
      Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * steps))
    )
    const on = kickLane(song).steps.includes(step)
    if (on === kickPaint.current) return
    const next = kickPaint.current ? [...kick.steps, step] : kick.steps.filter((x) => x !== step)
    setKick({ steps: next })
  }
  const onKickDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const r = kickRow.current?.getBoundingClientRect()
    if (!r) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const step = Math.min(
      steps - 1,
      Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * steps))
    )
    kickPaint.current = !kick.steps.includes(step)
    paintKick(e)
  }

  const bassCell = (e: ReactPointerEvent) => {
    const r = bassGrid.current?.getBoundingClientRect()
    if (!r) return { step: 0, note: BASS_LOW, x: 0 }
    const x = e.clientX - r.left
    return {
      step: Math.min(steps - 1, Math.max(0, Math.floor((x / r.width) * steps))),
      note: Math.min(
        BASS_HIGH,
        Math.max(BASS_LOW, BASS_HIGH - Math.floor((e.clientY - r.top) / d.bassRow))
      ),
      x,
    }
  }
  const bassHit = (c: { step: number; note: number }) =>
    bass.notes.findIndex((n) => n.note === c.note && c.step >= n.step && c.step < n.step + n.length)
  const putBass = (notes: BassNote[], keep: BassNote) => {
    const sorted = [...notes].sort((a, b) => a.step - b.step || a.note - b.note)
    setBass({ notes: sorted })
    return sorted.indexOf(keep)
  }
  const pickBass = (e: ReactPointerEvent, index: number) => {
    if (e.pointerType === "mouse") return
    setBassSel(index)
    setLastLane("bass")
  }
  const onBassDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointer.current = e.pointerType
    if (e.button !== 0) return
    const c = bassCell(e)
    e.currentTarget.setPointerCapture(e.pointerId)
    const hit = bassHit(c)
    if (hit >= 0) {
      pickBass(e, hit)
      holdToDelete(e, () => {
        bassDrag.current = null
        dropBass(hit)
      })
      const n = bass.notes[hit]
      const r = bassGrid.current?.getBoundingClientRect()
      const endX = r ? ((n.step + n.length) / steps) * r.width : 0
      bassDrag.current =
        endX - c.x <= d.edge
          ? { kind: "resize", index: hit }
          : { kind: "move", index: hit, grab: c.step - n.step }
      return
    }
    // a note on the same step as another takes its place: the bass is one voice
    const fresh: BassNote = { step: c.step, length: 4, note: c.note }
    const index = putBass([...bass.notes.filter((n) => n.step !== c.step), fresh], fresh)
    bassDrag.current = { kind: "draw", index }
    pickBass(e, index)
  }
  const onBassMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    wandered(e)
    const g = bassDrag.current
    if (!g) return
    const c = bassCell(e)
    const n = bass.notes[g.index]
    if (!n) return
    if (g.kind === "draw" || g.kind === "resize") {
      const length = Math.max(1, c.step - n.step + 1)
      if (length !== n.length)
        setBass({ notes: bass.notes.map((x, i) => (i === g.index ? { ...x, length } : x)) })
    } else {
      const step = Math.min(steps - n.length, Math.max(0, c.step - g.grab))
      if (step !== n.step || c.note !== n.note) {
        const moved = { ...n, step, note: c.note }
        const others = bass.notes.filter((x, i) => i !== g.index && x.step !== step)
        const index = putBass([...others, moved], moved)
        bassDrag.current = { ...g, index }
        pickBass(e, index)
      }
    }
  }
  const dropBass = (index: number) => {
    setSong((s) => ({
      ...s,
      bass: { ...bassLane(s), notes: bassLane(s).notes.filter((_, i) => i !== index) },
    }))
    setBassSel(null)
  }
  const removeBass = (e: ReactPointerEvent | React.MouseEvent) => {
    const hit = bassHit(bassCell(e as ReactPointerEvent))
    if (hit >= 0) dropBass(hit)
  }
  /* the toolbar's Delete, for a finger: the note it picked last, in the lane it picked it in */
  const canDelete = lastLane === "bass" ? bassSel !== null : selected !== null
  const deletePicked = () => {
    if (lastLane === "bass" && bassSel !== null) dropBass(bassSel)
    else if (lastLane === "monk" && selected !== null) remove(selected)
  }
  /* a double-tap or a long-press's contextmenu from a finger: the hold timer deletes instead */
  const byMouse = () => pointer.current === "mouse"

  const columns = (colour: string, every: number) =>
    `repeating-linear-gradient(to right, ${colour} 0 1px, transparent 1px calc(100% / ${steps / every}))`

  const sel = selected !== null ? song.notes[selected] : undefined
  const bars = Array.from({ length: song.bars }, (_, b) => b)

  return (
    <section
      aria-label="Piano roll window"
      className="flex flex-col overflow-hidden rounded-lg border border-[#141516] bg-[#2b2d31] text-[#d6d6d6] text-[11px] shadow-[0_8px_24px_rgb(0_0_0/0.25)]"
      style={{ fontFamily: SYSTEM_FONT }}
    >
      <div className="flex min-h-[24px] flex-wrap items-center justify-between gap-x-3 border-[#141516] border-b bg-gradient-to-b from-[#45484e] to-[#34363b] px-2 py-1">
        <span className="flex items-center gap-1.5 font-semibold text-[#ececec]">
          <span aria-hidden="true" className="grid h-3 w-3 grid-cols-2 gap-px">
            <span className="bg-[#7fcf4e]" />
            <span className="bg-[#efb23a]" />
            <span className="bg-[#5b8def]" />
            <span className="bg-[#ec6a7c]" />
          </span>
          Piano Roll: Monk
        </span>
        {isDemo(song) && (
          <span data-testid="seq-demo-caption" className="text-[#a9acb2]">
            Demo pattern, after Freaks (2014)
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1 border-[#141516] border-b bg-[#323438] px-2 py-1.5 pointer-coarse:gap-x-3 pointer-coarse:gap-y-1.5">
        <div className={group}>
          <button
            type="button"
            data-testid="seq-play"
            aria-pressed={seq.playing}
            className={`${tool} ${fill} ${seq.playing ? toolOn : ""}`}
            onClick={() => (seq.playing ? seq.stop() : void seq.play())}
          >
            <span aria-hidden="true">&#9654;</span>
            Play
          </button>
          <button
            type="button"
            className={`${tool} ${fill}`}
            disabled={!seq.playing}
            onClick={seq.stop}
          >
            <span aria-hidden="true" className="inline-block h-2 w-2 bg-current" />
            Stop
          </button>
          <button
            type="button"
            aria-pressed={seq.loop}
            className={`${tool} ${fill} ${seq.loop ? toolOn : ""}`}
            onClick={() => seq.setLoop(!seq.loop)}
          >
            <span aria-hidden="true">&#8635;</span>
            Loop
          </button>
        </div>
        <span className={sep} aria-hidden="true" />
        <div className={group}>
          <label className="flex items-center gap-1">
            <span className="text-[#a9acb2]">BPM</span>
            <input
              type="number"
              min={MIN_BPM}
              max={MAX_BPM}
              value={song.bpm}
              onChange={(e) => {
                const bpm = Number(e.target.value)
                if (bpm >= MIN_BPM && bpm <= MAX_BPM) setSong({ ...song, bpm })
              }}
              className={`${readout} w-14`}
              aria-label="Tempo in beats per minute"
            />
          </label>
          <label className="flex items-center gap-1">
            <span className="text-[#a9acb2]">Bars</span>
            <select
              value={song.bars}
              onChange={(e) => setSong({ ...song, bars: Number(e.target.value) })}
              className={`${readout} pr-0.5`}
            >
              {Array.from({ length: MAX_BARS - MIN_BARS + 1 }, (_, i) => i + MIN_BARS).map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
          {coarse && (
            <button
              type="button"
              data-testid="seq-delete"
              className={`${tool} ${fill} ml-auto`}
              disabled={!canDelete}
              onClick={deletePicked}
            >
              Delete
            </button>
          )}
        </div>
        <span className={sep} aria-hidden="true" />
        <div className={fileGrid}>
          <button type="button" data-testid="seq-save" className={third} onClick={seq.save}>
            Save
          </button>
          <button type="button" data-testid="seq-load" className={third} onClick={seq.load}>
            Load
          </button>
          <button
            type="button"
            data-testid="seq-demo"
            className={third}
            onClick={() => {
              seq.loadDemo()
              setSelected(null)
              setBassSel(null)
            }}
          >
            Load demo
          </button>
          <button
            type="button"
            className={half}
            onClick={() => {
              setSong({ ...song, notes: [] })
              setSelected(null)
              setBassSel(null)
            }}
          >
            Clear
          </button>
          <button
            type="button"
            data-testid="seq-export"
            className={half}
            disabled={seq.exporting}
            onClick={() => void seq.exportWav()}
          >
            Export WAV
          </button>
        </div>
      </div>

      {/* under a finger the grid takes its touches, so the roll is scrolled from the keys and
          the ruler, and the page from the keys or anywhere off the roll */}
      <div
        className="select-none overflow-x-auto overflow-y-hidden overscroll-x-contain bg-[#1e1f22] [-webkit-touch-callout:none]"
        // keys pressed here edit the roll and must not also sing
        onKeyDownCapture={(e) => {
          if ((e.key === "Delete" || e.key === "Backspace") && selected !== null) {
            e.preventDefault()
            e.stopPropagation()
            remove(selected)
          }
        }}
      >
        <div
          className="grid min-w-[640px]"
          style={{
            gridTemplateColumns: `${keysW}px 1fr`,
            minWidth: coarse ? keysW + steps * TOUCH_STEP_W : undefined,
          }}
        >
          <div
            aria-hidden="true"
            className="sticky left-0 z-10 border-[#141516] border-r bg-[#2b2d31]"
          >
            <div className="border-[#141516] border-b bg-[#383a3f]" style={{ height: d.ruler }} />
            {Array.from({ length: ROWS }, (_, r) => {
              const note = HIGH_NOTE - r
              const black = BLACK.has(note % 12)
              // a line under each white key, the way a keyboard's keys meet
              const meets = !black && !BLACK.has((note - 1) % 12)
              return (
                <div
                  key={note}
                  className={`relative bg-[#ececec] ${meets ? "border-[#8d8f93] border-b" : ""}`}
                  style={{ height: d.row }}
                >
                  {black && (
                    <span className="absolute top-1/2 right-0 left-[60%] h-px bg-[#8d8f93]" />
                  )}
                  {black && (
                    <span className="absolute inset-y-0 left-0 w-[60%] rounded-r-[2px] bg-gradient-to-r from-[#111] to-[#2d2d2d] shadow-[1px_0_0_rgb(0_0_0/0.4)]" />
                  )}
                  {(note % 12 === 0 || note === HIGH_NOTE) && (
                    <span className="absolute right-1 bottom-0 text-[#333] text-[9px] leading-[14px]">
                      {noteName(note)}
                    </span>
                  )}
                </div>
              )
            })}
            <div
              className="relative border-[#141516] border-t bg-[#2b2d31] text-[#a9acb2] text-[9px]"
              style={{ height: d.lane }}
            >
              <span className="absolute top-1 left-1.5">Vowel</span>
              <span className="absolute top-0.5 right-1.5">i</span>
              <span className="absolute right-1.5 bottom-0.5">u</span>
            </div>
            <LaneHead
              name="Kick"
              muted={!!kick.muted}
              onMute={() => setKick({ muted: !kick.muted })}
              height={d.head}
            />
            <div className="border-[#141516] border-t bg-[#2b2d31]" style={{ height: d.kick }} />
            <LaneHead
              name="Bass"
              muted={!!bass.muted}
              onMute={() => setBass({ muted: !bass.muted })}
              height={d.head}
            />
            <div className="border-[#141516] border-t">
              {Array.from({ length: BASS_ROWS }, (_, r) => {
                const note = BASS_HIGH - r
                const black = BLACK.has(note % 12)
                return (
                  <div
                    key={note}
                    className={`relative ${black ? "bg-[#cfd0d2]" : "bg-[#ececec]"}`}
                    style={{ height: d.bassRow }}
                  >
                    {black && (
                      <span className="absolute inset-y-0 left-0 w-[60%] bg-gradient-to-r from-[#111] to-[#2d2d2d]" />
                    )}
                    {(note % 12 === 0 || note === BASS_HIGH) && (
                      <span className="absolute right-1 bottom-[-1px] text-[#333] text-[8px] leading-[8px]">
                        {noteName(note)}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <div>
            <div
              className="relative border-[#141516] border-b bg-gradient-to-b from-[#3e4045] to-[#34363a] text-[#c9cbd0]"
              style={{
                height: d.ruler,
                backgroundImage: columns("rgb(255 255 255 / 0.35)", STEPS_PER_BAR),
              }}
              aria-hidden="true"
            >
              <span
                className="absolute inset-x-0 bottom-0 h-1"
                style={{ backgroundImage: columns("rgb(255 255 255 / 0.25)", 4) }}
              />
              {bars.map((b) => (
                <span
                  key={b}
                  className="absolute top-0 pl-1 text-[10px] leading-[16px] pointer-coarse:text-[12px] pointer-coarse:leading-[28px]"
                  style={{ left: `${((b * STEPS_PER_BAR) / steps) * 100}%` }}
                >
                  {b + 1}
                </span>
              ))}
              {seq.step !== null && (
                <span
                  className="absolute bottom-0 h-0 w-0 -translate-x-1/2 border-x-[5px] border-x-transparent border-t-[6px] border-t-[#ffd23f]"
                  style={{ left: `${(seq.step / steps) * 100}%` }}
                />
              )}
            </div>

            <div
              ref={grid}
              role="application"
              aria-label="Piano roll"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: focus lets Delete remove a note
              tabIndex={0}
              data-testid="seq-grid"
              className="relative cursor-cell touch-none outline-none focus-visible:shadow-[inset_0_0_0_2px_#f5d142]"
              style={{
                height: ROWS * d.row,
                backgroundColor: "#3a3c41",
                backgroundImage: [
                  columns("rgb(255 255 255 / 0.34)", STEPS_PER_BAR),
                  columns("rgb(255 255 255 / 0.13)", 4),
                  columns("rgb(255 255 255 / 0.045)", 1),
                  `repeating-linear-gradient(to bottom, transparent 0 ${d.row - 1}px, rgb(0 0 0 / 0.28) ${d.row - 1}px ${d.row}px)`,
                  `linear-gradient(to bottom, ${Array.from({ length: ROWS }, (_, r) => {
                    const c = BLACK.has((HIGH_NOTE - r) % 12) ? "#2e3034" : "transparent"
                    return `${c} ${r * d.row}px ${(r + 1) * d.row}px`
                  }).join(", ")})`,
                ].join(", "),
              }}
              onPointerDown={onGridDown}
              onPointerMove={onGridMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onDoubleClick={(e) => {
                if (!byMouse()) return
                const c = cellAt(e as unknown as ReactPointerEvent, grid.current)
                const hit = song.notes.findIndex(
                  (n) => n.note === c.note && c.step >= n.step && c.step < n.step + n.length
                )
                if (hit >= 0) remove(hit)
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                if (!byMouse()) return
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
                  className={`pointer-events-none absolute overflow-hidden rounded-[2px] border shadow-[inset_0_2px_0_rgb(255_255_255/0.45),inset_0_-1px_0_rgb(0_0_0/0.25)] ${i === selected ? "border-white" : "border-black/60"}`}
                  style={{
                    left: `${(n.step / steps) * 100}%`,
                    width: `${(n.length / steps) * 100}%`,
                    top: (HIGH_NOTE - n.note) * d.row,
                    height: d.row - 1,
                    backgroundColor: vowelColour(n.vowel),
                    filter: i === selected ? "brightness(1.2)" : undefined,
                  }}
                >
                  <span className="absolute top-0 left-0.5 font-semibold text-[#111] text-[9px] leading-[14px]">
                    {vowelName(n.vowel)}
                  </span>
                </div>
              ))}
              {seq.step !== null && (
                <span
                  data-testid="seq-playhead"
                  className="pointer-events-none absolute top-0 h-full w-[2px] -translate-x-1/2 bg-[#ffd23f] shadow-[0_0_6px_rgb(255_210_63/0.7)]"
                  style={{ left: `${(seq.step / steps) * 100}%` }}
                />
              )}
            </div>

            <div
              ref={lane}
              title="Drag a note's stem up or down to change its vowel"
              className="relative touch-none border-[#141516] border-t"
              style={{
                height: d.lane,
                backgroundColor: "#26282b",
                backgroundImage: [
                  columns("rgb(255 255 255 / 0.26)", STEPS_PER_BAR),
                  columns("rgb(255 255 255 / 0.07)", 4),
                  `repeating-linear-gradient(to bottom, rgb(255 255 255 / 0.06) 0 1px, transparent 1px 25%)`,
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
                  className="pointer-events-none absolute bottom-0 flex justify-center"
                  style={{
                    left: `${(n.step / steps) * 100}%`,
                    width: `max(6px, ${(1 / steps) * 100}%)`,
                    height: `${Math.max(4, n.vowel * 100)}%`,
                  }}
                >
                  <span
                    className="h-full w-[2px]"
                    style={{ backgroundColor: vowelColour(n.vowel) }}
                  />
                  <span
                    className={`absolute -top-[3px] h-[6px] w-[6px] rounded-full border ${i === selected ? "border-white" : "border-black/60"}`}
                    style={{ backgroundColor: vowelColour(n.vowel) }}
                  />
                </span>
              ))}
              {seq.step !== null && (
                <span
                  className="pointer-events-none absolute top-0 h-full w-px bg-[#ffd23f]/70"
                  style={{ left: `${(seq.step / steps) * 100}%` }}
                />
              )}
            </div>

            <LaneLevel
              name="Kick"
              height={d.head}
              level={kick.level}
              onLevel={(level) => setKick({ level })}
            />
            <div
              ref={kickRow}
              role="application"
              data-testid="seq-kick"
              aria-label="Kick lane: press or drag along it to set and clear kicks"
              className="relative cursor-pointer touch-none border-[#141516] border-t"
              style={{
                height: d.kick,
                backgroundColor: "#303236",
                backgroundImage: [
                  columns("rgb(255 255 255 / 0.3)", STEPS_PER_BAR),
                  columns("rgb(255 255 255 / 0.12)", 4),
                  columns("rgb(255 255 255 / 0.05)", 1),
                ].join(", "),
                opacity: kick.muted ? 0.5 : 1,
              }}
              onPointerDown={onKickDown}
              onPointerMove={paintKick}
              onPointerUp={() => {
                kickPaint.current = null
              }}
              onPointerCancel={() => {
                kickPaint.current = null
              }}
            >
              {kick.steps.map((k) => (
                <span
                  key={k}
                  data-testid="seq-kick-hit"
                  className="pointer-events-none absolute top-[3px] bottom-[3px] rounded-[2px] border border-black/60 bg-[#e07b39] shadow-[inset_0_2px_0_rgb(255_255_255/0.4)]"
                  style={{
                    left: `calc(${(k / steps) * 100}% + 1px)`,
                    width: `calc(${100 / steps}% - 2px)`,
                  }}
                />
              ))}
              {seq.step !== null && (
                <span
                  className="pointer-events-none absolute top-0 h-full w-px bg-[#ffd23f]/70"
                  style={{ left: `${(seq.step / steps) * 100}%` }}
                />
              )}
            </div>

            <LaneLevel
              name="Bass"
              height={d.head}
              level={bass.level}
              onLevel={(level) => setBass({ level })}
              pump={bass.pump}
              onPump={(pump) => setBass({ pump })}
            />
            <div
              ref={bassGrid}
              role="application"
              data-testid="seq-bass"
              aria-label="Bass lane"
              className="relative cursor-cell touch-none border-[#141516] border-t"
              style={{
                height: BASS_ROWS * d.bassRow,
                backgroundColor: "#34363a",
                backgroundImage: [
                  columns("rgb(255 255 255 / 0.3)", STEPS_PER_BAR),
                  columns("rgb(255 255 255 / 0.11)", 4),
                  `linear-gradient(to bottom, ${Array.from({ length: BASS_ROWS }, (_, r) => {
                    const c = BLACK.has((BASS_HIGH - r) % 12) ? "#2b2d30" : "transparent"
                    return `${c} ${r * d.bassRow}px ${(r + 1) * d.bassRow}px`
                  }).join(", ")})`,
                ].join(", "),
                opacity: bass.muted ? 0.5 : 1,
              }}
              onPointerDown={onBassDown}
              onPointerMove={onBassMove}
              onPointerUp={() => {
                cancelHold()
                bassDrag.current = null
              }}
              onPointerCancel={() => {
                cancelHold()
                bassDrag.current = null
              }}
              onDoubleClick={(e) => byMouse() && removeBass(e)}
              onContextMenu={(e) => {
                e.preventDefault()
                if (byMouse()) removeBass(e)
              }}
            >
              {bass.notes.map((n, i) => (
                <div
                  key={`${n.step}-${n.note}`}
                  data-testid="seq-bass-note"
                  className={`pointer-events-none absolute rounded-[2px] border ${i === bassSel ? "border-white" : "border-black/60"} bg-[#b48cf0] shadow-[inset_0_1px_0_rgb(255_255_255/0.45)]`}
                  style={{
                    left: `${(n.step / steps) * 100}%`,
                    width: `${(n.length / steps) * 100}%`,
                    top: (BASS_HIGH - n.note) * d.bassRow,
                    height: d.bassRow,
                  }}
                />
              ))}
              {seq.step !== null && (
                <span
                  className="pointer-events-none absolute top-0 h-full w-px bg-[#ffd23f]/70"
                  style={{ left: `${(seq.step / steps) * 100}%` }}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-[#141516] border-t bg-[#323438] px-2 py-1 text-[#b4b7bd]">
        <span>
          {sel
            ? `${noteName(sel.note)}, ${sel.length}/16 at step ${sel.step + 1}, vowel ${vowelName(sel.vowel)} (${sel.vowel.toFixed(2)})${sel.gate !== undefined ? `, sounds ${Math.round(sel.gate * 100)}%` : ""}`
            : coarse
              ? "Tap the grid to add a note, drag to lengthen or move it, hold it to delete. The lane under it sets each vowel. Swipe the keys or ruler to scroll."
              : "Press the grid to draw a note; the lane under it sets each note's vowel. Kick and bass are below."}
        </span>
        <span data-testid="seq-status" aria-live="polite">
          {seq.status}
        </span>
      </div>
    </section>
  )
}
