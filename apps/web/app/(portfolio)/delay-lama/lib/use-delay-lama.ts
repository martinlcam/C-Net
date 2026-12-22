"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { DelayLamaAudio, type EngineState } from "@/lib/delay-lama/audio"
import { SendQueue } from "@/lib/delay-lama/gestures"
import {
  MONK_IDLE_START,
  MONK_TICK_MS,
  type MonkIdle,
  monkIdleTick,
  monkVowelFrame,
} from "@/lib/delay-lama/monk-anim"
import { applyState, DEFAULT_PARAMS, P, type Preset } from "@/lib/delay-lama/params"
import { midiToEvent, NOTE_ACTIVE } from "@/lib/delay-lama/processor"
import { normalizeReverb, REVERB_OFF, type ReverbSettings } from "@/lib/delay-lama/reverb"

/** Two octaves of the computer keyboard, as trackers lay them out: Z row low, Q row high. */
const KEY_NOTES: Record<string, number> = {
  KeyZ: 0,
  KeyS: 1,
  KeyX: 2,
  KeyD: 3,
  KeyC: 4,
  KeyV: 5,
  KeyG: 6,
  KeyB: 7,
  KeyH: 8,
  KeyN: 9,
  KeyJ: 10,
  KeyM: 11,
  Comma: 12,
  KeyQ: 12,
  Digit2: 13,
  KeyW: 14,
  Digit3: 15,
  KeyE: 16,
  KeyR: 17,
  Digit5: 18,
  KeyT: 19,
  Digit6: 20,
  KeyY: 21,
  Digit7: 22,
  KeyU: 23,
  KeyI: 24,
}

export type MidiState = "off" | "connecting" | "on" | "unsupported" | "denied"

/*
 * Everything the panel, the keys and the roll share: the parameters as the panel shows them,
 * whether a note sounds, the monk's frame, and the one AudioContext, started on a gesture.
 */
export function useDelayLama() {
  const audio = useMemo(() => new DelayLamaAudio(), [])
  /** what the controls send, kept in the order they sent it while audio starts */
  const queue = useMemo(() => new SendQueue(), [])
  const [params, setParams] = useState<number[]>(() => DEFAULT_PARAMS.slice())
  const paramsRef = useRef(params)
  paramsRef.current = params
  /** the reverb after the monk: the page's, not MonkSynth's, off until it is turned up */
  const [reverb, setReverbState] = useState<ReverbSettings>(REVERB_OFF)
  const reverbRef = useRef(reverb)
  reverbRef.current = reverb
  const [noteActive, setNoteActive] = useState(false)
  const [idle, setIdle] = useState<MonkIdle>(MONK_IDLE_START)
  const [audioOn, setAudioOn] = useState(false)
  /** "stale" when the worklet the browser loaded is not the one this page was built with */
  const [engine, setEngine] = useState<EngineState>("unknown")
  const [midi, setMidi] = useState<MidiState>("off")
  const [midiInputs, setMidiInputs] = useState<string[]>([])
  const [octave, setOctave] = useState(4)
  const octaveRef = useRef(octave)
  octaveRef.current = octave
  const [held, setHeld] = useState<ReadonlySet<number>>(new Set())
  /** the vowel the sequencer is singing, shown while it plays */
  const [seqVowel, setSeqVowel] = useState<number | null>(null)

  const start = useCallback(async () => {
    // iOS mutes Web Audio with the ring switch unless the page says it plays media
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session && session.type !== "playback") session.type = "playback"
    await audio.start(paramsRef.current, reverbRef.current)
    setAudioOn(audio.running)
  }, [audio])

  // a touch is a gesture only as it lifts: wake a context its press made but could not start
  useEffect(() => {
    const wake = () => void audio.wake().then(() => setAudioOn(audio.running))
    const opts = { capture: true, passive: true }
    window.addEventListener("pointerup", wake, opts)
    window.addEventListener("touchend", wake, opts)
    return () => {
      window.removeEventListener("pointerup", wake, opts)
      window.removeEventListener("touchend", wake, opts)
    }
  }, [audio])

  useEffect(() => audio.onEngine(setEngine), [audio])

  useEffect(() => {
    const off = audio.onReply((r) => {
      setParams((prev) => {
        let next = prev
        for (const c of r.changes) {
          if (c.id === NOTE_ACTIVE) setNoteActive(c.value > 0.5)
          else if (c.id >= 0 && c.id < prev.length && prev[c.id] !== c.value) {
            if (next === prev) next = prev.slice()
            next[c.id] = c.value
          }
        }
        return next
      })
    })
    return () => {
      off()
      void audio.close()
    }
  }, [audio])

  // the idle timer runs only while no note sounds; a note's end restarts the hold
  useEffect(() => {
    if (noteActive) {
      setIdle(MONK_IDLE_START)
      return
    }
    const t = setInterval(() => setIdle(monkIdleTick), MONK_TICK_MS)
    return () => clearInterval(t)
  }, [noteActive])

  const setParam = useCallback(
    (id: number, value: number) => {
      setParams((prev) => {
        if (prev[id] === value) return prev
        const next = prev.slice()
        next[id] = value
        return next
      })
      queue.after(start(), () => audio.send({ type: "param", id, value }))
    },
    [audio, start, queue]
  )

  /** Change the reverb, all of it or some: the Reverb slider moves the amount, a song all three. */
  const setReverb = useCallback(
    (patch: Partial<ReverbSettings>) => {
      const next = normalizeReverb({ ...reverbRef.current, ...patch })
      reverbRef.current = next
      setReverbState(next)
      queue.after(start(), () => audio.send({ type: "reverb", settings: next }))
    },
    [audio, start, queue]
  )

  const loadPreset = useCallback(
    (preset: Preset) => {
      const next = applyState(paramsRef.current, preset.values)
      setParams(next)
      queue.after(start(), () => audio.send({ type: "state", values: next }))
    },
    [audio, start, queue]
  )

  const noteOn = useCallback(
    (note: number) => {
      setHeld((h) => new Set(h).add(note))
      queue.after(start(), () => audio.send({ type: "noteOn", note, velocity: 1 }))
    },
    [audio, start, queue]
  )

  const noteOff = useCallback(
    (note: number) => {
      setHeld((h) => {
        const n = new Set(h)
        n.delete(note)
        return n
      })
      // behind its note-on, which may still be waiting for the worklet to load
      queue.next(() => audio.send({ type: "noteOff", note }))
    },
    [audio, queue]
  )

  const allOff = useCallback(() => {
    setHeld(new Set())
    queue.next(() => audio.send({ type: "allOff" }))
  }, [audio, queue])

  // the computer keyboard, ignored while typing in a field
  useEffect(() => {
    const down = new Map<string, number>()
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      return (
        !!t &&
        (t.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName)) &&
        (t as HTMLInputElement).type !== "range"
      )
    }
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e)) return
      if (e.code === "BracketLeft" || e.code === "BracketRight") {
        setOctave((o) => Math.min(7, Math.max(1, o + (e.code === "BracketLeft" ? -1 : 1))))
        return
      }
      const off = KEY_NOTES[e.code]
      if (off === undefined || down.has(e.code)) return
      e.preventDefault()
      const note = (octaveRef.current + 1) * 12 + off
      down.set(e.code, note)
      noteOn(note)
    }
    const onUp = (e: KeyboardEvent) => {
      const note = down.get(e.code)
      if (note === undefined) return
      down.delete(e.code)
      noteOff(note)
    }
    const onBlur = () => {
      for (const note of down.values()) noteOff(note)
      down.clear()
    }
    window.addEventListener("keydown", onDown)
    window.addEventListener("keyup", onUp)
    window.addEventListener("blur", onBlur)
    return () => {
      window.removeEventListener("keydown", onDown)
      window.removeEventListener("keyup", onUp)
      window.removeEventListener("blur", onBlur)
    }
  }, [noteOn, noteOff])

  const connectMidi = useCallback(async () => {
    if (!("requestMIDIAccess" in navigator)) {
      setMidi("unsupported")
      return
    }
    setMidi("connecting")
    void start()
    let access: MIDIAccess
    try {
      access = await navigator.requestMIDIAccess({ sysex: false })
    } catch {
      setMidi("denied")
      return
    }
    const bind = () => {
      const names: string[] = []
      for (const input of access.inputs.values()) {
        names.push(input.name ?? "MIDI input")
        input.onmidimessage = (m: MIDIMessageEvent) => {
          if (!m.data) return
          const ev = midiToEvent(m.data, paramsRef.current[P.PitchBendRouting], 0)
          if (!ev) return
          if (ev.kind === "param") {
            setParams((prev) => {
              const next = prev.slice()
              next[ev.id] = ev.value
              return next
            })
            audio.send({ type: "param", id: ev.id, value: ev.value })
          } else if (ev.kind === "noteOn") {
            // lit on the on-screen keys too, as a computer key lights them
            setHeld((h) => new Set(h).add(ev.note))
            audio.send({ type: "noteOn", note: ev.note, velocity: ev.velocity })
          } else {
            setHeld((h) => {
              const n = new Set(h)
              n.delete(ev.note)
              return n
            })
            audio.send({ type: "noteOff", note: ev.note })
          }
        }
      }
      setMidiInputs(names)
    }
    bind()
    access.onstatechange = bind
    setMidi("on")
  }, [audio, start])

  const vowel = seqVowel ?? params[P.Vowel]
  const monkFrame = noteActive ? monkVowelFrame(vowel) : idle.frame

  return {
    audio,
    audioOn,
    engine,
    start,
    params,
    setParam,
    reverb,
    setReverb,
    loadPreset,
    noteActive,
    monkFrame,
    vowel,
    setSeqVowel,
    noteOn,
    noteOff,
    allOff,
    held,
    octave,
    setOctave,
    midi,
    midiInputs,
    connectMidi,
  }
}

export type DelayLama = ReturnType<typeof useDelayLama>
