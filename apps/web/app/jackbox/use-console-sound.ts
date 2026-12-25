"use client"

import { useReducedMotion } from "framer-motion"
import { useCallback, useEffect, useRef, useState } from "react"
import type { ConsolePhase } from "./console-phase"
import {
  mayPlay,
  readMuted,
  SOUND_VOLUME,
  SOUNDS,
  type Sound,
  soundDelay,
  soundFile,
  soundFor,
  writeMuted,
} from "./console-sound"

export type ConsoleSound = {
  muted: boolean
  toggleMuted: () => void
  /** For a click on one of the console's keys. */
  press: () => void
}

/*
 * Plays the console's clips at the animation's own moments (console-sound.ts says which). No
 * clip is fetched, let alone heard, before this visitor's first click or key on the page; none
 * plays while the game's stream is up, and those still sounding stop when it comes up. The
 * mute choice is kept in the browser. Reduced motion does not mute: it is about movement.
 */
export function useConsoleSound(phase: ConsolePhase, streaming: boolean): ConsoleSound {
  const reduce = useReducedMotion() ?? false
  const [muted, setMuted] = useState(false)
  const clips = useRef<Partial<Record<Sound, HTMLAudioElement>>>({})
  const hearing = useRef({ muted: false, unlocked: false, streaming })
  hearing.current.streaming = streaming

  useEffect(() => {
    const kept = readMuted(window.localStorage)
    hearing.current.muted = kept
    setMuted(kept)
    const unlock = () => {
      hearing.current.unlocked = true
      for (const sound of SOUNDS) {
        if (clips.current[sound]) continue
        const clip = new Audio(soundFile(sound))
        clip.preload = "auto"
        clip.volume = SOUND_VOLUME
        clips.current[sound] = clip
      }
      document.removeEventListener("pointerdown", unlock, true)
      document.removeEventListener("keydown", unlock, true)
    }
    document.addEventListener("pointerdown", unlock, true)
    document.addEventListener("keydown", unlock, true)
    return () => {
      document.removeEventListener("pointerdown", unlock, true)
      document.removeEventListener("keydown", unlock, true)
      for (const clip of Object.values(clips.current)) clip.pause()
    }
  }, [])

  const hush = useCallback(() => {
    for (const clip of Object.values(clips.current)) clip.pause()
  }, [])

  const play = useCallback((sound: Sound) => {
    const clip = clips.current[sound]
    if (!clip || !mayPlay(hearing.current)) return
    clip.currentTime = 0
    clip.play().catch(() => {})
  }, [])

  const last = useRef(phase)
  useEffect(() => {
    const sound = soundFor(last.current, phase, reduce)
    last.current = phase
    if (!sound) return
    const delay = soundDelay(sound, reduce)
    if (delay === 0) {
      play(sound)
      return
    }
    // Left unplayed if the phase is over first; mayPlay is asked again when it is due.
    const timer = setTimeout(() => play(sound), delay)
    return () => clearTimeout(timer)
  }, [phase, reduce, play])

  useEffect(() => {
    if (streaming) hush()
  }, [streaming, hush])

  const toggleMuted = useCallback(() => {
    const next = !hearing.current.muted
    hearing.current.muted = next
    writeMuted(window.localStorage, next)
    setMuted(next)
    if (next) hush()
  }, [hush])

  const press = useCallback(() => play("key"), [play])
  return { muted, toggleMuted, press }
}
