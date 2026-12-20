"use client"

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { defaultParams, type ParamId, type ParamValues, type PitchBendMode } from "../dsp/params"
import type { MonkEvent, MonkState } from "../dsp/shell"
import { keyToNote } from "../keys"
import { midiToEvent } from "../midi"
import { MonkAudio } from "./client"

type AudioStatus = "off" | "starting" | "on" | "error"
type MidiStatus = "off" | "on" | "unsupported" | "denied"

type Monk = {
  status: AudioStatus
  error: string | null
  state: MonkState
  params: ParamValues
  /** Notes held by the computer keyboard, the on-screen keys or MIDI, for lighting the keys. */
  heldNotes: ReadonlySet<number>
  octave: number
  midi: MidiStatus
  midiInputs: string[]
  wheelMode: PitchBendMode
  /** Must be called from a click or key press: browsers keep audio off until then. */
  start: () => Promise<void>
  enableMidi: () => Promise<void>
  setParam: (id: ParamId, value: number) => void
  setParams: (values: ParamValues) => void
  setWheelMode: (mode: PitchBendMode) => void
  setOctave: (octave: number) => void
  noteOn: (note: number) => void
  noteOff: (note: number) => void
  xyOn: (pitch: number, vowel: number) => void
  xyMove: (pitch: number, vowel: number) => void
  xyOff: () => void
  panic: () => void
  getAudio: () => MonkAudio | null
}

const idle: MonkState = { noteActive: false, vowel: 0.5, pitch: 0.5, level: 0 }
const Ctx = createContext<Monk | null>(null)

export function useMonk(): Monk {
  const v = useContext(Ctx)
  if (!v) throw new Error("useMonk needs a MonkProvider")
  return v
}

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName))

export function MonkProvider({ children }: Readonly<{ children: ReactNode }>) {
  const audio = useRef<MonkAudio | null>(null)
  const [status, setStatus] = useState<AudioStatus>("off")
  const [error, setError] = useState<string | null>(null)
  const [state, setState] = useState<MonkState>(idle)
  const [params, setParamsState] = useState<ParamValues>(defaultParams)
  const paramsRef = useRef(params)
  const [held, setHeld] = useState<ReadonlySet<number>>(new Set())
  const [octave, setOctaveState] = useState(0)
  const octaveRef = useRef(0)
  const [midi, setMidi] = useState<MidiStatus>("off")
  const [midiInputs, setMidiInputs] = useState<string[]>([])
  const [wheelMode, setWheelModeState] = useState<PitchBendMode>("classic")
  const keyNotes = useRef(new Map<string, number>())

  const send = useCallback((events: MonkEvent[]) => audio.current?.send(events), [])

  const start = useCallback(async () => {
    if (audio.current) {
      await audio.current.ctx.resume()
      return
    }
    setStatus("starting")
    try {
      audio.current = await MonkAudio.create(paramsRef.current, (next) =>
        // the worklet reports ~45 times a second; only a change the page can show re-renders it
        setState((prev) =>
          prev.noteActive === next.noteActive &&
          Math.abs(prev.vowel - next.vowel) < 0.004 &&
          Math.abs(prev.pitch - next.pitch) < 0.004
            ? prev
            : next
        )
      )
      setStatus("on")
      setError(null)
    } catch (err) {
      setStatus("error")
      setError(err instanceof Error ? err.message : "Audio could not start")
    }
  }, [])

  const setParam = useCallback(
    (id: ParamId, value: number) => {
      paramsRef.current = { ...paramsRef.current, [id]: value }
      setParamsState(paramsRef.current)
      send([{ type: "param", id, value }])
    },
    [send]
  )

  const setParams = useCallback(
    (values: ParamValues) => {
      paramsRef.current = values
      setParamsState(values)
      send(
        Object.entries(values).map(([id, value]) => ({ type: "param", id: id as ParamId, value }))
      )
    },
    [send]
  )

  const setWheelMode = useCallback(
    (mode: PitchBendMode) => {
      setWheelModeState(mode)
      send([{ type: "wheelMode", mode }])
    },
    [send]
  )

  const mark = useCallback((note: number, on: boolean) => {
    setHeld((prev) => {
      const next = new Set(prev)
      if (on) next.add(note)
      else next.delete(note)
      return next
    })
  }, [])

  const noteOn = useCallback(
    (note: number) => {
      send([{ type: "noteOn", note }])
      mark(note, true)
    },
    [send, mark]
  )
  const noteOff = useCallback(
    (note: number) => {
      send([{ type: "noteOff", note }])
      mark(note, false)
    },
    [send, mark]
  )

  const xyOn = useCallback(
    (pitch: number, vowel: number) => send([{ type: "xyOn", pitch, vowel }]),
    [send]
  )
  const xyMove = useCallback(
    (pitch: number, vowel: number) => send([{ type: "xyMove", pitch, vowel }]),
    [send]
  )
  const xyOff = useCallback(() => send([{ type: "xyOff" }]), [send])

  const panic = useCallback(() => {
    audio.current?.clear()
    send([{ type: "allOff" }])
    keyNotes.current.clear()
    setHeld(new Set())
  }, [send])

  const setOctave = useCallback((o: number) => {
    octaveRef.current = Math.max(-2, Math.min(2, o))
    setOctaveState(octaveRef.current)
  }, [])

  // computer keyboard: A-K and the row above play notes, Z and X shift the octave
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      if (e.code === "KeyZ") return setOctave(octaveRef.current - 1)
      if (e.code === "KeyX") return setOctave(octaveRef.current + 1)
      const note = keyToNote(e.code, octaveRef.current)
      if (note === undefined || !audio.current || keyNotes.current.has(e.code)) return
      keyNotes.current.set(e.code, note)
      noteOn(note)
    }
    const up = (e: KeyboardEvent) => {
      const note = keyNotes.current.get(e.code)
      if (note === undefined) return
      keyNotes.current.delete(e.code)
      noteOff(note)
    }
    const blur = () => panic()
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", blur)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", blur)
    }
  }, [noteOn, noteOff, panic, setOctave])

  const enableMidi = useCallback(async () => {
    if (!("requestMIDIAccess" in navigator)) return setMidi("unsupported")
    try {
      const access = await navigator.requestMIDIAccess()
      const attach = () => {
        const names: string[] = []
        for (const input of access.inputs.values()) {
          names.push(input.name ?? "MIDI input")
          input.onmidimessage = (m) => {
            if (!m.data) return
            const ev = midiToEvent(m.data)
            if (!ev) return
            send([ev])
            if (ev.type === "noteOn") mark(ev.note, true)
            if (ev.type === "noteOff") mark(ev.note, false)
          }
        }
        setMidiInputs(names)
      }
      attach()
      access.onstatechange = attach
      setMidi("on")
    } catch {
      setMidi("denied")
    }
  }, [send, mark])

  useEffect(
    () => () => {
      void audio.current?.close()
      audio.current = null
    },
    []
  )

  const value = useMemo<Monk>(
    () => ({
      status,
      error,
      state,
      params,
      heldNotes: held,
      octave,
      midi,
      midiInputs,
      wheelMode,
      start,
      enableMidi,
      setParam,
      setParams,
      setWheelMode,
      setOctave,
      noteOn,
      noteOff,
      xyOn,
      xyMove,
      xyOff,
      panic,
      getAudio: () => audio.current,
    }),
    [
      status,
      error,
      state,
      params,
      held,
      octave,
      midi,
      midiInputs,
      wheelMode,
      start,
      enableMidi,
      setParam,
      setParams,
      setWheelMode,
      setOctave,
      noteOn,
      noteOff,
      xyOn,
      xyMove,
      xyOff,
      panic,
    ]
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
