"use client"

import { Download, Play, Repeat, Square } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { renderOffline } from "../lib/audio/client"
import { useMonk } from "../lib/audio/MonkContext"
import { defaultParams } from "../lib/dsp/params"
import {
  emptyPattern,
  fitNotes,
  MAX_TEMPO,
  MIN_TEMPO,
  type Pattern,
  passEvents,
  passSeconds,
  STEPS_PER_BAR,
  stepSeconds,
  totalSteps,
} from "../lib/sequencer"
import { loadFromStorage, saveToStorage } from "../lib/storage"
import { encodeWav } from "../lib/wav"
import { BAR_OPTIONS, PianoRoll } from "./PianoRoll"
import { buttonPrimary, buttonQuiet, buttonQuietOn, field } from "./ui"

const LOOKAHEAD = 0.6 // seconds before a pass ends that the next one is queued
const START_DELAY = 0.08

type Run = { passStart: number; queuedNext: boolean }

const LENGTHS = [1, 2, 4, 8]

export function Sequencer() {
  const monk = useMonk()
  const [pattern, setPattern] = useState<Pattern>(emptyPattern)
  const [brushLength, setBrushLength] = useState(2)
  const [brushVowel, setBrushVowel] = useState(0.5)
  const [playing, setPlaying] = useState(false)
  const [head, setHead] = useState<number | null>(null)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const run = useRef<Run | null>(null)
  const patternRef = useRef(pattern)
  patternRef.current = pattern
  // the provider's value changes with every report from the audio thread; callbacks read it here
  const monkRef = useRef(monk)
  monkRef.current = monk

  const queue = useCallback((p: Pattern, passStart: number, from: number) => {
    monkRef.current.getAudio()?.sendAt(passEvents(p, passStart, from))
  }, [])

  const stop = useCallback(() => {
    run.current = null
    setPlaying(false)
    setHead(null)
    const m = monkRef.current
    m.panic()
    // the sequencer moved the engine's vowel; put back the one the panel shows
    m.getAudio()?.send([{ type: "param", id: "vowel", value: m.params.vowel }])
  }, [])

  const play = async () => {
    await monk.start()
    const audio = monk.getAudio()
    if (!audio) return
    const passStart = audio.ctx.currentTime + START_DELAY
    run.current = { passStart, queuedNext: false }
    queue(patternRef.current, passStart, passStart)
    setPlaying(true)
  }

  // the playhead, and queueing each next pass of a loop just before the last one ends
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = () => {
      const audio = monkRef.current.getAudio()
      const r = run.current
      const p = patternRef.current
      if (!audio || !r) return
      const now = audio.ctx.currentTime
      const len = passSeconds(p)
      if (p.loop) {
        if (!r.queuedNext && now > r.passStart + len - LOOKAHEAD) {
          r.queuedNext = true
          queue(p, r.passStart + len, r.passStart + len)
        }
        if (now >= r.passStart + len) {
          r.passStart += len
          r.queuedNext = false
        }
      } else if (now > r.passStart + len + 0.05) {
        stop()
        return
      }
      setHead(Math.max(0, (now - r.passStart) / stepSeconds(p.tempo)))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, queue, stop])

  // an edit while playing: queue the rest of the pass again from where it is
  const edit = (next: Pattern) => {
    const audio = monk.getAudio()
    const r = run.current
    const old = patternRef.current
    setPattern(next)
    patternRef.current = next
    if (!playing || !audio || !r) return
    const now = audio.ctx.currentTime
    const pos = Math.max(0, (now - r.passStart) / stepSeconds(old.tempo))
    audio.clear()
    audio.send([{ type: "allOff" }])
    const steps = totalSteps(next)
    const posInPass = next.loop ? pos % steps : Math.min(pos, steps)
    r.passStart = now - posInPass * stepSeconds(next.tempo)
    r.queuedNext = false
    queue(next, r.passStart, now)
  }

  const audition = (note: number) => {
    if (playing || monk.status !== "on") return
    monk.noteOn(note)
    window.setTimeout(() => monk.noteOff(note), 250)
  }

  const save = () => {
    const ok = saveToStorage({ pattern, params: monk.params })
    setMessage(ok ? "Saved in this browser." : "Could not save: browser storage is unavailable.")
  }

  const load = () => {
    const saved = loadFromStorage(defaultParams())
    if (!saved) return setMessage("Nothing saved yet.")
    edit(saved.pattern)
    monk.setParams(saved.params)
    setMessage("Loaded.")
  }

  const exportWav = async () => {
    setBusy(true)
    setMessage("Rendering...")
    try {
      const tail = 3 + monk.params.release * 5
      const buffer = await renderOffline(
        monk.params,
        passEvents(pattern, 0),
        passSeconds(pattern) + tail
      )
      const url = URL.createObjectURL(encodeWav(buffer))
      const a = document.createElement("a")
      a.href = url
      a.download = "delay-lama.wav"
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setMessage("Exported delay-lama.wav.")
    } catch {
      setMessage("This browser could not render the file.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {playing ? (
          <button type="button" className={buttonPrimary} onClick={stop}>
            <Square className="size-4" aria-hidden="true" /> Stop
          </button>
        ) : (
          <button type="button" className={buttonPrimary} onClick={play}>
            <Play className="size-4" aria-hidden="true" /> Play
          </button>
        )}
        <button
          type="button"
          aria-pressed={pattern.loop}
          className={pattern.loop ? buttonQuietOn : buttonQuiet}
          onClick={() => edit({ ...pattern, loop: !pattern.loop })}
        >
          <Repeat className="size-4" aria-hidden="true" /> Loop
        </button>
        <label className="flex items-center gap-2 text-sm text-gc-ink-soft">
          Tempo
          <input
            type="number"
            min={MIN_TEMPO}
            max={MAX_TEMPO}
            value={pattern.tempo}
            onChange={(e) => {
              const t = Math.round(Number(e.target.value))
              if (Number.isFinite(t))
                edit({ ...pattern, tempo: Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, t)) })
            }}
            className={`${field} w-20`}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-gc-ink-soft">
          Bars
          <select
            value={pattern.bars}
            onChange={(e) => {
              const bars = Number(e.target.value)
              edit({ ...pattern, bars, notes: fitNotes(pattern.notes, bars * STEPS_PER_BAR) })
            }}
            className={field}
          >
            {BAR_OPTIONS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-gc-ink-soft">
          Note length
          <select
            value={brushLength}
            onChange={(e) => setBrushLength(Number(e.target.value))}
            className={field}
          >
            {LENGTHS.map((l) => (
              <option key={l} value={l}>
                {l}/16
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-gc-ink-soft">
          New note vowel
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(brushVowel * 100)}
            onChange={(e) => setBrushVowel(Number(e.target.value) / 100)}
            className="w-24 accent-gc-ink"
          />
        </label>
      </div>

      <PianoRoll
        pattern={pattern}
        onChange={edit}
        brushLength={brushLength}
        brushVowel={brushVowel}
        head={head}
        onAudition={audition}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={buttonQuiet} onClick={save}>
          Save
        </button>
        <button type="button" className={buttonQuiet} onClick={load}>
          Load
        </button>
        <button
          type="button"
          className={buttonQuiet}
          onClick={() => edit({ ...pattern, notes: [] })}
        >
          Clear
        </button>
        <button
          type="button"
          className={buttonQuiet}
          onClick={exportWav}
          disabled={busy || pattern.notes.length === 0}
        >
          <Download className="size-4" aria-hidden="true" /> Export WAV
        </button>
        <output className="block text-sm text-gc-ink-soft">{message}</output>
      </div>
      <p className="max-w-[60ch] text-xs text-gc-muted">
        One voice. Touching notes glide into each other at the portamento setting; leave a gap for a
        fresh start. The panel's knobs, delay and envelope settings are part of the sound and of
        what Save keeps.
      </p>
    </div>
  )
}
