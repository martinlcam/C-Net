"use client"

import { AnimatePresence, cubicBezier, motion, useReducedMotion } from "framer-motion"
import { Volume2, VolumeX } from "lucide-react"
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { SNAP } from "@/app/cnet/dashboard/_components/dash-page"
import { BoxArt, SLOT_ATTR } from "./bookcase"
import type { BoxLook } from "./bookcase-layout"
import css from "./console.module.css"
import { CartArt, ConsoleBack, ConsoleFront } from "./console-art"
import {
  aspectAt,
  CART_ASPECT,
  CART_BOX,
  CART_DROP,
  CART_RISE,
  CART_VIEW,
  KEY_TRAVEL,
  keyHit,
  turnAt,
  unitOn,
  VIEW,
} from "./console-draw"
import { BEAT_MS, type ConsolePhase, INSERT_EASE, INSERT_MS } from "./console-phase"
import { type FlightNotes, type Spot, spotOf } from "./use-console"

/*
 * The machine the picked box goes into, shown on the stage's screen while the stream is not up:
 * Martin's picture of a console, traced (console-art.tsx), the picked pack standing in its slot
 * as the picture's cartridge. It is one picture that scales with the screen, as large as fits,
 * so it reads the same on a phone and in full screen. Which pose it is in comes from the phase
 * alone (console-phase.ts); the CSS does the moving.
 */

type Power = "off" | "boot" | "on" | "fault" | "eject"

const POWER: Record<ConsolePhase, Power> = {
  unknown: "off",
  shelf: "off",
  flying: "off",
  aligning: "off",
  seating: "off",
  latching: "boot",
  booting: "boot",
  ready: "on",
  fault: "fault",
  unlatching: "eject",
  rejecting: "fault",
  ejecting: "eject",
  ejected: "eject",
  leaving: "eject",
  returning: "off",
}

/*
 * What the machine is doing, in a word. The window on the deck is too small for one, so it
 * shows it as a light and the word is on the chip in the stage's corner, where it can be read
 * at a phone's width. Part of the picture, so hidden from readers.
 */
const READOUT: Record<Power, string> = {
  off: "INSERT",
  boot: "LOADING",
  on: "READY",
  fault: "ERROR",
  eject: "EJECT",
}

const EJECT_HIT = keyHit("eject")
const PLAY_HIT = keyHit("play")

const ease = cubicBezier(...SNAP)
const easeInOut = cubicBezier(...INSERT_EASE)

/** How far above its hanging place, in the picture's pixels, the box arrives before it lines up. */
const HOVER = 12

const slotOf = (packId: string) => document.querySelector(`[${SLOT_ATTR}="${CSS.escape(packId)}"]`)

type Props = {
  /** False once the stream is up: the drawing fades off it. */
  show: boolean
  phase: ConsolePhase
  /** The phase is waiting for the screen to change size: nothing sets off yet. */
  held: boolean
  packId: string | null
  look: BoxLook | null
  notes: FlightNotes
  /** What there is to know (the seats are full, an error), set to the left of the box. */
  aside?: ReactNode
  /**
   * Pressing the machine's green key joins the game (or tries again): its name for screen
   * readers and the tooltip, and what it does. Left out when there is nothing to join.
   */
  play?: { label: string; onPress: () => void }
  /** Pressing the machine's red key ejects the game; left out for those who may not. */
  onEject?: () => void
  ejectDisabled?: boolean
  /** The console's own sounds: whether they are off, and the button that turns them. */
  sound?: { muted: boolean; onToggle: () => void }
  /** Said to screen readers only. */
  children?: ReactNode
}

export function ConsoleScene({
  show,
  phase,
  held,
  packId,
  look,
  notes,
  aside,
  play,
  onEject,
  ejectDisabled = false,
  sound,
  children,
}: Readonly<Props>) {
  const reduce = useReducedMotion() ?? false
  const cart = useRef<HTMLDivElement>(null)
  const scene = useRef<HTMLDivElement>(null)
  const flying = phase === "flying" && show && !reduce && !held

  // Where the box hangs once it is out, for the flight home after the stage has gone. Noted
  // every frame: the stage may be on its way back to the page from full screen meanwhile.
  useLayoutEffect(() => {
    if (phase !== "leaving") return
    let frame = 0
    const note = () => {
      if (cart.current) notes.ejected.current = spotOf(cart.current)
      frame = requestAnimationFrame(note)
    }
    note()
    return () => cancelAnimationFrame(frame)
  }, [phase, notes])

  useEffect(() => {
    if (phase === "flying" && scene.current?.parentElement) {
      bringIntoView(scene.current.parentElement, reduce)
    }
  }, [phase, reduce])

  const power = POWER[phase]
  const vars = {
    "--seating": CART_DROP.seating,
    "--home": CART_DROP.home,
    "--fault": CART_DROP.fault,
    "--travel": KEY_TRAVEL,
    "--view-w": VIEW.width,
    "--view-h": VIEW.height,
    "--hover": HOVER,
    "--line-up-ms": `${INSERT_MS.lineUp}ms`,
    "--push-ms": `${INSERT_MS.push}ms`,
    "--latch-ms": `${INSERT_MS.latch}ms`,
    "--insert-ease": `cubic-bezier(${INSERT_EASE.join(", ")})`,
  } as CSSProperties
  return (
    <>
      <AnimatePresence>
        {show && (
          <motion.div
            key="console"
            ref={scene}
            className={css.scene}
            data-phase={phase}
            data-power={power}
            data-play={play ? "" : undefined}
            style={vars}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.15, ease: SNAP } }}
            exit={{ opacity: 0, scale: 1.04, transition: { duration: 0.3, ease: SNAP } }}
          >
            <div className={css.set}>
              <div className={css.rig} aria-hidden="true">
                <ConsoleBack />
                {look && (
                  <div ref={cart} className={css.cart} style={CART_BOX}>
                    <CartArt look={look} />
                  </div>
                )}
                <ConsoleFront />
              </div>
              {onEject && (
                <button
                  type="button"
                  className={css.ejectKey}
                  style={EJECT_HIT}
                  onClick={onEject}
                  disabled={ejectDisabled}
                  aria-label="Eject (the red key on the console)"
                  title="Eject"
                />
              )}
              {play && (
                <button
                  type="button"
                  className={css.playKey}
                  style={PLAY_HIT}
                  onClick={play.onPress}
                  aria-label={`${play.label} (the green key on the console)`}
                  title={play.label}
                />
              )}
              <div className={css.message}>
                {aside && <div className={css.aside}>{aside}</div>}
                {children}
              </div>
            </div>
            <span className={css.status} aria-hidden="true">
              <span className={css.statusLight} />
              {READOUT[power]}
            </span>
            {sound && (
              <button
                type="button"
                className={css.muteKey}
                onClick={sound.onToggle}
                aria-pressed={sound.muted}
                aria-label="Mute the console's sounds"
                title={sound.muted ? "Console sounds are off" : "Console sounds are on"}
              >
                {sound.muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {flying && look && (
        <Flight
          look={look}
          from={() => takeOff(scene.current, notes, packId)}
          to={() => endOrNull(cart.current, 1)}
          duration={INSERT_MS.flight}
          easing={easeInOut}
        />
      )}
    </>
  )
}

/**
 * The box on its way home from the console to its place on the shelf, once the stage is gone.
 * It is drawn over the page, in the body, because the stage it left is no longer there.
 */
export function ReturnFlight({
  packId,
  look,
  notes,
  shelf,
}: Readonly<{
  packId: string
  look: BoxLook
  notes: FlightNotes
  shelf: { current: HTMLElement | null }
}>) {
  const reduce = useReducedMotion() ?? false
  if (reduce || typeof document === "undefined" || !notes.ejected.current) return null
  return createPortal(
    <Flight
      look={look}
      from={() => (notes.ejected.current ? endAt(notes.ejected.current, 1) : null)}
      to={() => endOrNull(slotOf(packId), 0) ?? into(shelf.current)}
      duration={BEAT_MS.returning ?? 300}
      easing={ease}
    />,
    document.body
  )
}

/* A click from a while ago is not where this flight starts: someone else started this game. */
function recentPick(notes: FlightNotes) {
  const pick = notes.picked.current
  return pick && Date.now() - pick.at < 2_500 ? pick : null
}

/** What the thing in the air is at one end: the box off the shelf (0), or the cartridge (1). */
type Form = 0 | 1

/**
 * One end of a flight: the box's centre, its height on screen, its turn, how solid it is, and
 * which of its two shapes it has there.
 */
type End = { x: number; y: number; height: number; turn: number; opacity: number; form: Form }

/* A box wider than it is tall is one lying down on the shelf: its length runs across. */
function endAt(spot: Spot, form: Form): End {
  const lying = form === 0 && spot.width > spot.height
  return {
    x: spot.left + spot.width / 2,
    y: spot.top + spot.height / 2,
    height: lying ? spot.width : spot.height,
    turn: lying ? -90 : 0,
    opacity: 1,
    form,
  }
}

const endOrNull = (el: Element | null, form: Form): End | null =>
  el ? endAt(spotOf(el), form) : null

/*
 * Where the box sets off from on its way in. On the page: its place on the shelf, as it was
 * clicked or as it stands. In full screen the shelf is not there to leave, so the box comes in
 * over the edge of the screen instead, from the side its place on the shelf was on.
 */
function takeOff(scene: Element | null, notes: FlightNotes, packId: string | null): End | null {
  const pick = recentPick(notes)
  if (scene && document.fullscreenElement?.contains(scene)) {
    return overTheEdge(scene, (pick?.across ?? 0) < 0.5 ? -1 : 1)
  }
  const spot = pick ?? (packId ? slotOf(packId)?.getBoundingClientRect() : null)
  return spot ? endAt(spot, 0) : below(scene)
}

/*
 * Just off the left (-1) or right (1) edge of the screen: a little nearer than the console, so
 * a little larger, a little higher than where it will hang, and tipped the way it is going. It
 * comes in over the table, clear of the console, and straightens up above the slot.
 */
function overTheEdge(scene: Element, side: -1 | 1): End {
  const r = scene.getBoundingClientRect()
  const unit = unitOn(r.width, r.height)
  const height = unit * CART_VIEW.height * 1.2
  const middle = CART_VIEW.y - CART_RISE + CART_VIEW.height / 2 - VIEW.y
  const hangs = r.top + (r.height - unit * VIEW.height) / 2 + unit * middle
  return {
    x: side < 0 ? r.left - height * 0.3 : r.right + height * 0.3,
    y: hangs - unit * VIEW.height * 0.05,
    height,
    turn: -side * 16,
    opacity: 1,
    form: 0,
  }
}

/** No shelf place to set off from: the box comes up from under the screen. */
function below(scene: Element | null): End | null {
  if (!scene) return null
  const r = scene.getBoundingClientRect()
  const height = unitOn(r.width, r.height) * CART_VIEW.height
  return {
    x: r.left + r.width / 2,
    y: r.bottom + height * 0.6,
    height,
    turn: 0,
    opacity: 1,
    form: 0,
  }
}

/** No place on the shelf to land on (a box that lies in a stack): it fades into the shelf. */
function into(shelf: Element | null): End | null {
  if (!shelf) return null
  const r = shelf.getBoundingClientRect()
  return {
    x: r.left + r.width / 2,
    y: r.top + Math.min(r.height / 2, 240),
    height: 120,
    turn: 0,
    opacity: 0,
    form: 0,
  }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** The height both shapes of the thing in the air are laid out at, before they are scaled. */
const FLIGHT_BASE = 220

/*
 * The box in the air between two places. It leaves the shelf as the box that stood there, spine
 * out, turns to show its face on the way, and arrives as the cartridge that goes into the slot
 * (and the other way round going home): the two are drawn one over the other, the same size,
 * and the one gives way to the other as the thing widens. It follows its landing place every
 * frame, since that moves under it: the page scrolls to the stage on the way in, and the shelf
 * slides up on the way home. Only transforms and opacity change.
 */
function Flight({
  look,
  from,
  to,
  duration,
  easing,
}: Readonly<{
  look: BoxLook
  /** Asked once, as the box sets off. */
  from: () => End | null
  /** Asked every frame. */
  to: () => End | null
  /** In ms: the slow way in (INSERT_MS.flight), or one quick beat home. */
  duration: number
  easing: (t: number) => number
}>) {
  const el = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const cartridge = useRef<HTMLDivElement>(null)
  const ends = useRef({ from, to, duration, easing })
  ends.current = { from, to, duration, easing }

  // On the way home it is drawn on the body, outside the shelf's own lettering: it takes that
  // from a box on the shelf, so its title is set in the same face all the way.
  useLayoutEffect(() => {
    const shelved = document.querySelector(`[${SLOT_ATTR}]`)
    const face = shelved ? getComputedStyle(shelved).getPropertyValue("--font-spine") : ""
    if (face) el.current?.style.setProperty("--font-spine", face)
  }, [])
  const boxAspect = look.width / look.height

  useLayoutEffect(() => {
    const node = el.current
    if (!node) return
    const start = ends.current.from()
    const began = performance.now()
    let landing: End | null = null
    let frame = 0
    const draw = (now: number) => {
      landing = ends.current.to() ?? landing
      const a = start ?? landing
      if (a && landing) {
        const raw = Math.min(1, (now - began) / ends.current.duration)
        const t = ends.current.easing(raw)
        const arc = Math.sin(Math.PI * t)
        const lift = arc * Math.min(36, Math.abs(landing.y - a.y) * 0.08)
        const lean = arc * 4 * Math.sign(landing.x - a.x)
        const x = mix(a.x, landing.x, t)
        const y = mix(a.y, landing.y, t) - lift
        const scale = mix(a.height, landing.height, t) / FLIGHT_BASE
        const turn = mix(a.turn, landing.turn, t) + lean
        node.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${turn}deg) scale(${scale})`
        node.style.opacity = String(mix(a.opacity, landing.opacity, t))
        // Which shape it has follows the clock, not the eased way: it is mid-turn mid-flight.
        const shown = turnAt(a.form, landing.form, raw)
        const aspect = aspectAt(boxAspect, shown)
        if (box.current) {
          box.current.style.transform = `scaleX(${aspect / boxAspect})`
          box.current.style.opacity = String(1 - Math.max(0, (shown - 0.6) / 0.4))
        }
        if (cartridge.current) {
          cartridge.current.style.transform = `scaleX(${aspect / CART_ASPECT})`
          cartridge.current.style.opacity = String(shown)
        }
      }
      frame = requestAnimationFrame(draw)
    }
    draw(began)
    return () => cancelAnimationFrame(frame)
  }, [boxAspect])

  return (
    <div ref={el} className={css.flight} style={{ opacity: 0 }} aria-hidden="true">
      <div
        ref={box}
        className={css.flightShape}
        style={{ height: FLIGHT_BASE, aspectRatio: `${look.width} / ${look.height}` }}
      >
        <BoxArt look={look} />
      </div>
      <div
        ref={cartridge}
        className={css.flightShape}
        style={{ height: FLIGHT_BASE, aspectRatio: `${CART_VIEW.width} / ${CART_VIEW.height}` }}
      >
        <CartArt look={look} />
      </div>
    </div>
  )
}

/* Scroll the stage into view over one beat, if any of it is off the screen. */
function bringIntoView(stage: Element, reduce: boolean) {
  if (document.fullscreenElement || getComputedStyle(stage).position === "fixed") return
  const margin = 16
  const r = stage.getBoundingClientRect()
  const room = window.innerHeight - margin * 2
  let by = 0
  if (r.top < margin || r.height > room) by = r.top - margin
  else if (r.bottom > window.innerHeight - margin) by = r.bottom - (window.innerHeight - margin)
  if (Math.abs(by) < 1) return
  const from = window.scrollY
  if (reduce) {
    window.scrollTo(0, from + by)
    return
  }
  const began = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - began) / 300)
    window.scrollTo(0, from + by * ease(t))
    if (t < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
