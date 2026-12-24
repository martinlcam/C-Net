"use client"

import { useReducedMotion } from "framer-motion"
import {
  type MouseEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react"
import type { JackboxStatus } from "@/lib/jackbox-api"
import {
  BEAT_MS,
  type ConsolePhase,
  consoleReducer,
  INITIAL_CONSOLE,
  stageShown,
  stageStatus,
  waitsOnScreen,
} from "./console-phase"

/** A box-shaped place on the screen, in viewport pixels. */
export type Spot = { left: number; top: number; width: number; height: number }

/** Where the box sets off from, each way: noted by one side of the flight for the other. */
export type FlightNotes = {
  /**
   * The shelf button that was clicked, as it stood then, when (ms), and how far across the
   * window its middle was (0 to 1): all that is left of its place once the screen is full.
   */
  picked: RefObject<(Spot & { at: number; across: number }) | null>
  /** The box above the slot, as the stage last drew it. */
  ejected: RefObject<Spot | null>
}

export type ConsoleDeck = {
  phase: ConsolePhase
  /** The pack in the machine or on its way: its place on the shelf stays empty. */
  pack: string | null
  /** The stage is on the page. */
  shown: boolean
  /**
   * The phase is waiting on the browser, its clock not yet running: a picked box until the
   * screen is full (or was refused), a box going home until the screen is back on the page.
   */
  held: boolean
  /** For the click that picks a box, when it asks for full screen: the flight waits for it. */
  holdForScreen: () => void
  /** The status to draw the stage for (stageState), or null while there is none. */
  status: JackboxStatus | null
  shelfRef: RefObject<HTMLElement | null>
  /** For the shelf's onClickCapture: notes where the clicked box stands. */
  notePick: (event: MouseEvent<HTMLElement>) => void
  notes: FlightNotes
}

export const SNAP_CSS = "cubic-bezier(0.22, 1, 0.36, 1)"

/* A browser that never says how a full screen request went is not waited on for longer. */
const HOLD_MAX_MS = 1_500

type Synced = { status: JackboxStatus | null; pick: string | null; failed: boolean }

/*
 * Follows the machine's status with the console's phases (console-phase.ts), and runs the
 * clock for the timed ones. It reads the shelf's own state and changes none of it: `pick` is
 * the pack a click has just asked for (the shelf's own pick state, set in the click itself),
 * `problem` says that the call failed.
 *
 * The model is brought up to date while rendering, not in an effect, so the render the click
 * flushes already has the stage in it: the shelf asks for full screen on it in that same click.
 */
export function useConsole(
  status: JackboxStatus | null,
  pick: string | null,
  problem: string | null
): ConsoleDeck {
  const reduce = useReducedMotion() ?? false
  const [model, dispatch] = useReducer(consoleReducer, INITIAL_CONSOLE)
  const failed = problem !== null
  const [synced, setSynced] = useState<Synced>({ status: null, pick: null, failed: false })
  if (synced.status !== status || synced.pick !== pick || synced.failed !== failed) {
    setSynced({ status, pick, failed })
    dispatch({
      type: "sync",
      state: status?.state ?? null,
      pack: status?.pack ?? null,
      picking: pick,
      failed,
      fresh: synced.status !== status,
    })
  }

  const { phase } = model
  const { held, holdForScreen } = useScreenHold(phase)
  useEffect(() => {
    const ms = BEAT_MS[phase]
    if (ms === undefined || held) return
    // Reduced motion: nothing travels, so only the fade keeps its time.
    const wait = reduce && phase !== "leaving" ? 0 : ms
    const timer = setTimeout(() => dispatch({ type: "beat", phase }), wait)
    return () => clearTimeout(timer)
  }, [phase, reduce, held])

  const shown = stageShown(phase)
  const shelfRef = useShelfSlide(shown, reduce)
  const picked = useRef<(Spot & { at: number; across: number }) | null>(null)
  const ejected = useRef<Spot | null>(null)
  const notes = useMemo(() => ({ picked, ejected }), [])

  const notePick = useCallback((event: MouseEvent<HTMLElement>) => {
    const button = (event.target as Element).closest("button")
    if (!button || button.disabled) return
    const spot = spotOf(button)
    const across = (spot.left + spot.width / 2) / Math.max(1, window.innerWidth)
    picked.current = { ...spot, at: Date.now(), across }
  }, [])

  const shownStatus = useMemo(
    () => stageStatus(status, phase, model.pack),
    [status, phase, model.pack]
  )

  return {
    phase,
    pack: model.pack,
    shown,
    held,
    holdForScreen,
    status: shownStatus,
    shelfRef,
    notePick,
    notes,
  }
}

/*
 * Holds the two phases that wait on the browser (waitsOnScreen), for HOLD_MAX_MS at most, and
 * leaves full screen for a box going home: the stage is about to go, and would take full
 * screen with it.
 */
function useScreenHold(phase: ConsolePhase) {
  const [asked, setAsked] = useState(false)
  const [full, setFull] = useState(false)
  const [overdue, setOverdue] = useState(false)

  useEffect(() => {
    const answered = () => {
      setAsked(false)
      setFull(document.fullscreenElement !== null)
    }
    setFull(document.fullscreenElement !== null)
    document.addEventListener("fullscreenchange", answered)
    document.addEventListener("fullscreenerror", answered)
    return () => {
      document.removeEventListener("fullscreenchange", answered)
      document.removeEventListener("fullscreenerror", answered)
    }
  }, [])

  const waiting = waitsOnScreen(phase, asked, full)
  useEffect(() => {
    if (!waiting) {
      setOverdue(false)
      setAsked(false)
      return
    }
    const timer = setTimeout(() => setOverdue(true), HOLD_MAX_MS)
    return () => clearTimeout(timer)
  }, [waiting])

  useEffect(() => {
    if (phase === "leaving" && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    }
  }, [phase])

  const holdForScreen = useCallback(() => setAsked(true), [])
  return { held: waiting && !overdue, holdForScreen }
}

export function spotOf(el: Element): Spot {
  const { left, top, width, height } = el.getBoundingClientRect()
  return { left, top, width, height }
}

/*
 * The stage comes and goes above the shelf, which moves the shelf a stage's height in one
 * frame. This turns that jump into a slide: the shelf is put back where it was with a transform
 * and let go, so nothing is laid out twice.
 */
function useShelfSlide(shown: boolean, reduce: boolean): RefObject<HTMLElement | null> {
  const ref = useRef<HTMLElement | null>(null)
  const last = useRef<{ top: number; shown: boolean } | null>(null)
  const slide = useRef<Animation | null>(null)

  // Scroll anchoring would hide the jump from the measurement in some browsers and not others.
  useEffect(() => {
    const root = document.documentElement
    const before = root.style.overflowAnchor
    root.style.overflowAnchor = "none"
    return () => {
      root.style.overflowAnchor = before
    }
  }, [])

  // Measured after every render, so the place it slides from is never stale.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const before = last.current
    // A slide under way is left to finish; its transform would also spoil the measurement.
    if (slide.current?.playState === "running" && before?.shown === shown) return
    slide.current?.cancel()
    slide.current = null
    const top = el.getBoundingClientRect().top + window.scrollY
    last.current = { top, shown }
    if (!before || before.shown === shown || reduce) return
    const moved = before.top - top
    if (Math.abs(moved) < 1 || typeof el.animate !== "function") return
    slide.current = el.animate(
      [{ transform: `translateY(${moved}px)` }, { transform: "translateY(0)" }],
      { duration: 300, easing: SNAP_CSS }
    )
  })

  return ref
}
