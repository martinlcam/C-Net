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
} from "react"
import type { JackboxStatus } from "@/lib/jackbox-api"
import {
  BEAT_MS,
  type ConsolePhase,
  consoleReducer,
  INITIAL_CONSOLE,
  stageShown,
  stageState,
} from "./console-phase"

/** A box-shaped place on the screen, in viewport pixels. */
export type Spot = { left: number; top: number; width: number; height: number }

/** Where the box sets off from, each way: noted by one side of the flight for the other. */
export type FlightNotes = {
  /** The shelf button that was clicked, as it stood then, and when (ms). */
  picked: RefObject<(Spot & { at: number }) | null>
  /** The box above the slot, as the stage last drew it. */
  ejected: RefObject<Spot | null>
}

export type ConsoleDeck = {
  phase: ConsolePhase
  /** The pack in the machine or on its way: its place on the shelf stays empty. */
  pack: string | null
  /** The stage is on the page. */
  shown: boolean
  /** The status to draw the stage for (stageState), or null while there is none. */
  status: JackboxStatus | null
  shelfRef: RefObject<HTMLElement | null>
  /** For the shelf's onClickCapture: notes where the clicked box stands. */
  notePick: (event: MouseEvent<HTMLElement>) => void
  notes: FlightNotes
}

export const SNAP_CSS = "cubic-bezier(0.22, 1, 0.36, 1)"

const PICK_PREFIX = "start:"

/*
 * Follows the machine's status with the console's phases (console-phase.ts), and runs the
 * clock for the timed ones. It reads the shelf's own state and changes none of it: `busy` says
 * which pack a start call is out for, `problem` that it failed.
 */
export function useConsole(
  status: JackboxStatus | null,
  busy: string | null,
  problem: string | null
): ConsoleDeck {
  const reduce = useReducedMotion() ?? false
  const [model, dispatch] = useReducer(consoleReducer, INITIAL_CONSOLE)
  const seen = useRef<JackboxStatus | null>(null)
  const picking = busy?.startsWith(PICK_PREFIX) ? busy.slice(PICK_PREFIX.length) : null
  const failed = problem !== null

  useEffect(() => {
    const fresh = seen.current !== status
    seen.current = status
    dispatch({
      type: "sync",
      state: status?.state ?? null,
      pack: status?.pack ?? null,
      picking,
      failed,
      fresh,
    })
  }, [status, picking, failed])

  const { phase } = model
  useEffect(() => {
    const ms = BEAT_MS[phase]
    if (ms === undefined) return
    // Reduced motion: nothing travels, so only the fade keeps its time.
    const wait = reduce && phase !== "leaving" ? 0 : ms
    const timer = setTimeout(() => dispatch({ type: "beat", phase }), wait)
    return () => clearTimeout(timer)
  }, [phase, reduce])

  const shown = stageShown(phase)
  const shelfRef = useShelfSlide(shown, reduce)
  const picked = useRef<(Spot & { at: number }) | null>(null)
  const ejected = useRef<Spot | null>(null)
  const notes = useMemo(() => ({ picked, ejected }), [])

  const notePick = useCallback((event: MouseEvent<HTMLElement>) => {
    const button = (event.target as Element).closest("button")
    if (button && !button.disabled) picked.current = { ...spotOf(button), at: Date.now() }
  }, [])

  const shownStatus = useMemo(() => {
    if (!status || !shown) return null
    const state = stageState(phase, status.state)
    return state === status.state ? status : { ...status, state, pack: model.pack }
  }, [status, shown, phase, model.pack])

  return { phase, pack: model.pack, shown, status: shownStatus, shelfRef, notePick, notes }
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
