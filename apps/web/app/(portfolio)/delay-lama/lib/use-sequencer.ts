"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { renderOffline } from "@/lib/delay-lama/audio"
import { P } from "@/lib/delay-lama/params"
import { REVERB_OFF } from "@/lib/delay-lama/reverb"
import {
  backingEvents,
  normalizeSong,
  parseSession,
  SONG_STORAGE_KEY,
  type Song,
  serializeSession,
  songEvents,
  songFrames,
  stepSeconds,
  totalSteps,
} from "@/lib/delay-lama/song"
import { encodeWav, peak } from "@/lib/delay-lama/wav"
import { DEMO_SONG, DEMO_SOUND, isDemo, withDemoSound } from "./demo-song"
import type { DelayLama } from "./use-delay-lama"

/** seconds of the delay's and reverb's tail after the last note in an export */
const EXPORT_TAIL = 4
const EXPORT_RATE = 48000
/** how far ahead a loop's next pass is handed to the worklet */
const LOOKAHEAD = 0.3

type Pass = { start: number; song: Song }

/*
 * Plays the song on the live worklet: each pass of the roll goes over as one batch of events at
 * exact frames, the monk's and the backing's alike, the next sent while the current one plays, so
 * timing never rests on the main thread. An edit is heard from the next pass on.
 */
export function useSequencer(lama: DelayLama, initial: Song) {
  // only lama's stable members go in the hooks' deps: the object itself is new each render
  const { audio, start: startAudio, setSeqVowel, loadPreset, setParam, setReverb } = lama
  const paramsRef = useRef(lama.params)
  paramsRef.current = lama.params
  const reverbRef = useRef(lama.reverb)
  reverbRef.current = lama.reverb
  const [song, setSongState] = useState<Song>(initial)
  const songRef = useRef(song)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(true)
  const loopRef = useRef(loop)
  loopRef.current = loop
  const [step, setStep] = useState<number | null>(null)
  const [status, setStatus] = useState("")
  const [exporting, setExporting] = useState(false)
  const passes = useRef<Pass[]>([])
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const raf = useRef(0)
  /*
   * The demo's sound (no delay, a short release and its reverb) is owed until it is first played
   * or exported: the page opens on the demo, but audio waits for a press. A visitor who moves the
   * delay, release or reverb first keeps theirs.
   */
  const demoSoundOwed = useRef(isDemo(initial))
  const delay = lama.params[P.Delay]
  const release = lama.params[P.Release]
  const reverbAmount = lama.reverb.amount
  const opened = useRef({ delay, release, reverbAmount })
  useEffect(() => {
    const o = opened.current
    if (delay !== o.delay || release !== o.release || reverbAmount !== o.reverbAmount)
      demoSoundOwed.current = false
  }, [delay, release, reverbAmount])

  const applyDemoSound = useCallback(() => {
    demoSoundOwed.current = false
    for (const [id, value] of DEMO_SOUND) setParam(id, value)
    if (DEMO_SONG.reverb) setReverb(DEMO_SONG.reverb)
  }, [setParam, setReverb])

  const setSong = useCallback((s: Song | ((prev: Song) => Song)) => {
    setSongState((prev) => {
      const next = normalizeSong(typeof s === "function" ? s(prev) : s)
      songRef.current = next
      return next
    })
  }, [])

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
    cancelAnimationFrame(raf.current)
    passes.current = []
    audio.send({ type: "clear" })
    audio.send({ type: "allOff" })
    setSeqVowel(null)
    setStep(null)
    setPlaying(false)
  }, [audio, setSeqVowel])

  const schedulePass = useCallback(
    (start: number) => {
      const ctx = audio.ctx
      if (!ctx) return
      const s = songRef.current
      passes.current.push({ start, song: s })
      const frame = Math.round(start * ctx.sampleRate)
      audio.send({ type: "events", events: songEvents(s, ctx.sampleRate, frame) })
      // the kick and bass at the same frames, so they keep time with the monk
      const backing = backingEvents(s, ctx.sampleRate, frame)
      if (backing.length > 0) audio.send({ type: "backing", events: backing })
    },
    [audio]
  )

  const play = useCallback(async () => {
    await startAudio()
    const ctx = audio.ctx
    if (!ctx) return
    stop()
    if (demoSoundOwed.current && isDemo(songRef.current)) applyDemoSound()
    setPlaying(true)
    schedulePass(ctx.currentTime + 0.08)
    const passSeconds = (p: Pass) => songFrames(p.song, ctx.sampleRate) / ctx.sampleRate

    timer.current = setInterval(() => {
      const last = passes.current[passes.current.length - 1]
      if (!last) return
      const end = last.start + passSeconds(last)
      if (loopRef.current) {
        if (end - ctx.currentTime < LOOKAHEAD) schedulePass(end)
      } else if (ctx.currentTime > end + 0.05) {
        stop()
      }
      // forget passes long over
      passes.current = passes.current.filter((p) => p.start + passSeconds(p) > ctx.currentTime - 1)
    }, 50)

    const tick = () => {
      const t = ctx.currentTime
      const p = passes.current.find((x) => t >= x.start && t < x.start + passSeconds(x))
      if (p) {
        const at = (t - p.start) / stepSeconds(p.song.bpm)
        setStep(Math.min(totalSteps(p.song) - 1, Math.floor(at)))
        // the monk's face follows the note being sung
        const n = p.song.notes.findLast((x) => x.step <= at)
        if (n) setSeqVowel(n.vowel)
      }
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }, [audio, startAudio, setSeqVowel, schedulePass, stop, applyDemoSound])

  useEffect(() => stop, [stop])

  const save = useCallback(() => {
    try {
      // the reverb goes with the song, as the delay and release go with the parameters
      const reverb = reverbRef.current
      const s = { ...songRef.current, reverb: reverb.amount > 0 ? reverb : undefined }
      localStorage.setItem(SONG_STORAGE_KEY, serializeSession(s, paramsRef.current))
      setStatus("Saved in this browser")
    } catch {
      setStatus("This browser would not save it")
    }
  }, [])

  const load = useCallback(() => {
    const session = parseSession(localStorage.getItem(SONG_STORAGE_KEY))
    if (!session) {
      setStatus("Nothing saved yet")
      return
    }
    setSong(session.song)
    if (session.params.length > 0) loadPreset({ name: "Saved", values: session.params })
    // a session saved without a reverb was saved dry, as every one was before it had one
    setReverb(session.song.reverb ?? REVERB_OFF)
    setStatus("Loaded")
  }, [loadPreset, setSong, setReverb])

  // a visitor who saved a song comes back to it; anyone else starts on the demo. Only the notes
  // come back here: the saved sound waits for Load, which starts audio, and audio needs a press
  useEffect(() => {
    try {
      const session = parseSession(localStorage.getItem(SONG_STORAGE_KEY))
      if (session) setSong(session.song)
    } catch {
      // storage refused: the demo stays
    }
  }, [setSong])

  const loadDemo = useCallback(() => {
    setSong(DEMO_SONG)
    applyDemoSound()
    setStatus("Demo loaded")
  }, [setSong, applyDemoSound])

  const exportWav = useCallback(async () => {
    setExporting(true)
    setStatus("Rendering…")
    try {
      const s = songRef.current
      const frames = songFrames(s, EXPORT_RATE) + EXPORT_TAIL * EXPORT_RATE
      const owed = demoSoundOwed.current && isDemo(s)
      const buf = await renderOffline(
        owed ? withDemoSound(paramsRef.current) : paramsRef.current,
        songEvents(s, EXPORT_RATE),
        frames,
        EXPORT_RATE,
        backingEvents(s, EXPORT_RATE),
        owed ? DEMO_SONG.reverb : reverbRef.current
      )
      const channels = [buf.getChannelData(0), buf.getChannelData(1)]
      const loudest = peak(channels)
      const url = URL.createObjectURL(
        new Blob([encodeWav(channels, EXPORT_RATE)], { type: "audio/wav" })
      )
      const a = document.createElement("a")
      a.href = url
      a.download = "delay-lama.wav"
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      const db = loudest > 0 ? `${(20 * Math.log10(loudest)).toFixed(1)} dBFS peak` : "silent"
      setStatus(`Exported ${(frames / EXPORT_RATE).toFixed(1)} s, ${db}`)
    } catch (e) {
      setStatus(`Export failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setExporting(false)
    }
  }, [])

  return {
    song,
    setSong,
    playing,
    play,
    stop,
    loop,
    setLoop,
    step,
    save,
    load,
    loadDemo,
    exportWav,
    exporting,
    status,
  }
}
