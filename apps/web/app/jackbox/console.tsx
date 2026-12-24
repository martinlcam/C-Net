"use client"

import { AnimatePresence, cubicBezier, motion, useReducedMotion } from "framer-motion"
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { SNAP } from "@/app/cnet/dashboard/_components/dash-page"
import { BoxArt, SLOT_ATTR } from "./bookcase"
import type { BoxLook } from "./bookcase-layout"
import css from "./console.module.css"
import { BEAT_MS, type ConsolePhase } from "./console-phase"
import { type FlightNotes, type Spot, spotOf } from "./use-console"

/*
 * The machine the picked box goes into, drawn on the stage's screen while the stream is not up:
 * a top-loading console on a table, the box standing in its slot. The drawing is one 320 x 180
 * picture that scales with the screen, so it reads the same on a phone and in full screen.
 * Which pose it is in comes from the phase alone (console-phase.ts); the CSS does the moving.
 */

type Power = "off" | "boot" | "on" | "fault" | "eject"

const POWER: Record<ConsolePhase, Power> = {
  unknown: "off",
  shelf: "off",
  flying: "off",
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

/* What the little display on the front says. Part of the drawing, so hidden from readers. */
const READOUT: Record<Power, string> = {
  off: "INSERT",
  boot: "LOADING",
  on: "READY",
  fault: "ERROR",
  eject: "EJECT",
}

/** The box's height in the picture, and how far up the picture it hangs before it goes in. */
const CART = { height: 86, top: 11 }

const ease = cubicBezier(...SNAP)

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
  /** The thing to press (join, try again), set to the right of the box. */
  action?: ReactNode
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
  action,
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
  const cartWidth = look ? (CART.height * look.width) / look.height : 0
  // Half the slot's width: cut to the box, as a real one is to its cartridge.
  const slot = (cartWidth || 22) / 2 + 1.6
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
            style={{ "--glow": look?.palette.bg ?? "#ffffff" } as CSSProperties}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.15, ease: SNAP } }}
            exit={{ opacity: 0, scale: 1.04, transition: { duration: 0.3, ease: SNAP } }}
          >
            <div className={css.set}>
              <span className={css.table} aria-hidden="true" />
              <span className={css.wash} aria-hidden="true" />
              <div className={css.rig} aria-hidden="true">
                <ConsoleBack slot={slot} />
                {look && (
                  <div
                    ref={cart}
                    className={css.cart}
                    style={{ aspectRatio: `${look.width} / ${look.height}` }}
                  >
                    <BoxArt look={look} />
                  </div>
                )}
                <ConsoleFront readout={READOUT[power]} slot={slot} cartWidth={cartWidth} />
              </div>
              <div className={css.message}>
                {aside && <div className={css.aside}>{aside}</div>}
                {action && <div className={css.action}>{action}</div>}
                {children}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {flying && look && (
        <Flight
          look={look}
          from={() => takeOff(scene.current, notes, packId)}
          to={() => endOrNull(cart.current)}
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
      from={() => (notes.ejected.current ? endAt(notes.ejected.current) : null)}
      to={() => endOrNull(slotOf(packId)) ?? into(shelf.current)}
    />,
    document.body
  )
}

/* A click from a while ago is not where this flight starts: someone else started this game. */
function recentPick(notes: FlightNotes) {
  const pick = notes.picked.current
  return pick && Date.now() - pick.at < 2_500 ? pick : null
}

/** One end of a flight: the box's centre, its height on screen, its turn and how solid it is. */
type End = { x: number; y: number; height: number; turn: number; opacity: number }

/* A spot wider than it is tall is a box lying down on the shelf: its length runs across. */
function endAt(spot: Spot): End {
  const lying = spot.width > spot.height
  return {
    x: spot.left + spot.width / 2,
    y: spot.top + spot.height / 2,
    height: lying ? spot.width : spot.height,
    turn: lying ? -90 : 0,
    opacity: 1,
  }
}

const endOrNull = (el: Element | null): End | null => (el ? endAt(spotOf(el)) : null)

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
  return spot ? endAt(spot) : below(scene)
}

/*
 * Just off the left (-1) or right (1) edge of the screen: a little nearer than the console, so
 * a little larger, a little higher than where it will hang, and tipped the way it is going. It
 * comes in over the table, clear of the console, and straightens up above the slot.
 */
function overTheEdge(scene: Element, side: -1 | 1): End {
  const r = scene.getBoundingClientRect()
  const set = Math.min(r.height, (r.width * 9) / 16)
  const height = ((set * CART.height) / 180) * 1.2
  const hangs = r.top + (r.height - set) / 2 + (set * (CART.top + CART.height / 2)) / 180
  return {
    x: side < 0 ? r.left - height * 0.3 : r.right + height * 0.3,
    y: hangs - set * 0.05,
    height,
    turn: -side * 16,
    opacity: 1,
  }
}

/** No shelf place to set off from: the box comes up from under the screen. */
function below(scene: Element | null): End | null {
  if (!scene) return null
  const r = scene.getBoundingClientRect()
  const height = (r.height * CART.height) / 180
  return { x: r.left + r.width / 2, y: r.bottom + height * 0.6, height, turn: 0, opacity: 1 }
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
  }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/*
 * The box in the air between two places. It follows its landing place every frame, since that
 * moves under it: the page scrolls to the stage on the way in, and the shelf slides up on the
 * way home. Only its transform and opacity change.
 */
function Flight({
  look,
  from,
  to,
}: Readonly<{
  look: BoxLook
  /** Asked once, as the box sets off. */
  from: () => End | null
  /** Asked every frame. */
  to: () => End | null
}>) {
  const el = useRef<HTMLDivElement>(null)
  const ends = useRef({ from, to })
  ends.current = { from, to }

  useLayoutEffect(() => {
    const node = el.current
    if (!node) return
    const start = ends.current.from()
    const base = node.offsetHeight
    const began = performance.now()
    let landing: End | null = null
    let frame = 0
    const draw = (now: number) => {
      landing = ends.current.to() ?? landing
      const a = start ?? landing
      if (a && landing) {
        const t = ease(Math.min(1, (now - began) / (BEAT_MS.flying ?? 300)))
        const arc = Math.sin(Math.PI * t)
        const lift = arc * Math.min(36, Math.abs(landing.y - a.y) * 0.08)
        const lean = arc * 4 * Math.sign(landing.x - a.x)
        const x = mix(a.x, landing.x, t) - node.offsetWidth / 2
        const y = mix(a.y, landing.y, t) - base / 2 - lift
        const scale = mix(a.height, landing.height, t) / base
        const turn = mix(a.turn, landing.turn, t) + lean
        node.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${turn}deg) scale(${scale})`
        node.style.opacity = String(mix(a.opacity, landing.opacity, t))
      }
      frame = requestAnimationFrame(draw)
    }
    draw(began)
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div
      ref={el}
      className={css.flight}
      style={{ aspectRatio: `${look.width} / ${look.height}`, opacity: 0 }}
      aria-hidden="true"
    >
      <BoxArt look={look} />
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

const VIEW = "0 0 320 180"

function Defs() {
  return (
    <defs>
      <linearGradient id="jbx-top" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f7f4ec" />
        <stop offset="1" stopColor="#e4e0d4" />
      </linearGradient>
      <linearGradient id="jbx-front" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#dfdbcf" />
        <stop offset="0.55" stopColor="#cdc8ba" />
        <stop offset="1" stopColor="#b3ae9f" />
      </linearGradient>
      <linearGradient id="jbx-side" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#000" stopOpacity="0.26" />
        <stop offset="0.07" stopColor="#000" stopOpacity="0" />
        <stop offset="0.9" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.3" />
      </linearGradient>
      <linearGradient id="jbx-band" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#0e0e10" />
        <stop offset="1" stopColor="#222226" />
      </linearGradient>
      <linearGradient id="jbx-glass" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#020b09" />
        <stop offset="1" stopColor="#072019" />
      </linearGradient>
      <linearGradient id="jbx-well" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.7" />
      </linearGradient>
      <linearGradient id="jbx-key" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f0683c" />
        <stop offset="1" stopColor="#c43f1c" />
      </linearGradient>
      <radialGradient id="jbx-shadow">
        <stop offset="0" stopColor="#000" stopOpacity="0.75" />
        <stop offset="0.6" stopColor="#000" stopOpacity="0.35" />
        <stop offset="1" stopColor="#000" stopOpacity="0" />
      </radialGradient>
      <filter id="jbx-glow" x="-30%" y="-60%" width="160%" height="220%">
        <feGaussianBlur stdDeviation="0.9" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <filter id="jbx-halo" x="-200%" y="-200%" width="500%" height="500%">
        <feGaussianBlur stdDeviation="2.2" />
      </filter>
      <clipPath id="jbx-lip">
        <rect x="0" y="108.5" width="320" height="20" />
      </clipPath>
    </defs>
  )
}

/* The top of the case, seen a little from above: the slot's collar and the two keys' wells. */
function TopFace({ slot }: Readonly<{ slot: number }>) {
  const collar = slot + 4.6
  return (
    <>
      <path
        d="M80 100 H240 Q243.5 100 245 102.6 L254 113 H66 L75 102.6 Q76.5 100 80 100 Z"
        fill="url(#jbx-top)"
      />
      <path d="M81 100.4 H239" stroke="#fff" strokeWidth="0.7" opacity="0.8" />
      <path
        d={`M${160 - collar} 102 H${160 + collar} L${162.4 + collar} 110.6 H${157.6 - collar} Z`}
        fill="#34343a"
      />
      <path
        d={`M${160 - collar} 102 H${160 + collar} L${160.3 + collar} 103 H${159.7 - collar} Z`}
        fill="#55555c"
      />
      <path d="M93 104 H121 L122.4 109 H91.6 Z" fill="#c9c5b8" />
      <path d="M201 104 H229 L230.4 109 H199.6 Z" fill="#26262a" />
    </>
  )
}

/* Everything behind the box: the shadow on the table, the top of the case, the slot's hole. */
function ConsoleBack({ slot }: Readonly<{ slot: number }>) {
  return (
    <svg className={css.layer} viewBox={VIEW} aria-hidden="true">
      <Defs />
      <ellipse cx="160" cy="168.5" rx="112" ry="7.5" fill="url(#jbx-shadow)" />
      <TopFace slot={slot} />
      <path
        d={`M${160 - slot} 103.5 H${160 + slot} L${161.2 + slot} 108.5 H${158.8 - slot} Z`}
        fill="#040405"
      />
    </svg>
  )
}

const PORTS = [185, 214]
const VENTS = [157.6, 159.9, 162.2]
const BARS = [0, 1, 2, 3, 4, 5]

/* Everything in front of the box: the slot's near lip, and the face with its lights. */
function ConsoleFront({
  readout,
  slot,
  cartWidth,
}: Readonly<{ readout: string; slot: number; cartWidth: number }>) {
  return (
    <svg className={css.layer} viewBox={VIEW} aria-hidden="true">
      {/* the slot swallows the box's foot in shade, */}
      <rect
        className={css.well}
        x={160 - cartWidth / 2}
        y="96"
        width={cartWidth}
        height="12.5"
        fill="url(#jbx-well)"
      />
      {/* and the near half of the top hides the rest of it */}
      <g clipPath="url(#jbx-lip)">
        <TopFace slot={slot} />
      </g>

      <g className={css.eject}>
        <rect x="96" y="98.6" width="22" height="8.4" rx="1.6" fill="url(#jbx-key)" />
        <rect x="96.8" y="99.1" width="20.4" height="1.1" rx="0.5" fill="#fff" opacity="0.45" />
      </g>
      <g className={css.switch}>
        <rect x="203" y="100.4" width="11" height="6.8" rx="1.3" fill="#77746c" />
        <rect x="203.7" y="100.9" width="9.6" height="1" rx="0.5" fill="#fff" opacity="0.4" />
        <path d="M206.5 103 V106 M208.5 103 V106 M210.5 103 V106" stroke="#4d4b45" />
      </g>

      <path d="M66 113 H254 V159 Q254 165 248 165 H72 Q66 165 66 159 Z" fill="url(#jbx-front)" />
      <path d="M66 113 H254 V159 Q254 165 248 165 H72 Q66 165 66 159 Z" fill="url(#jbx-side)" />
      <path d="M66.5 113.5 H253.5" stroke="#fff" strokeWidth="0.9" opacity="0.6" />
      <rect x="66" y="117.4" width="188" height="2" fill="#e2532b" />
      <rect x="66" y="120.2" width="188" height="0.9" fill="#f0a63a" />
      <path d="M66 124.6 H254" stroke="#000" strokeWidth="0.5" opacity="0.22" />
      <path d="M66 125.1 H254" stroke="#fff" strokeWidth="0.4" opacity="0.4" />

      <rect x="76" y="128" width="168" height="26" rx="3" fill="url(#jbx-band)" />
      <rect x="76" y="128" width="168" height="26" rx="3" fill="none" stroke="#000" opacity="0.5" />
      <path d="M79 153.6 H241" stroke="#fff" strokeWidth="0.5" opacity="0.28" />

      <circle className={css.halo} cx="86.5" cy="138" r="3.4" filter="url(#jbx-halo)" />
      <circle cx="86.5" cy="138" r="2.5" fill="#060607" />
      <circle className={css.led} cx="86.5" cy="138" r="1.9" />
      <circle cx="85.9" cy="137.3" r="0.6" fill="#fff" opacity="0.5" />
      <text className={css.label} x="86.5" y="147.6" textAnchor="middle">
        POWER
      </text>

      <rect x="97" y="132" width="80" height="18" rx="1.6" fill="url(#jbx-glass)" />
      <rect x="97" y="132" width="80" height="18" rx="1.6" fill="none" stroke="#000" />
      <g className={css.readout} filter="url(#jbx-glow)">
        <text className={css.word} x="102" y="143.7">
          {readout}
        </text>
        {BARS.map((i) => (
          <rect
            key={i}
            className={css.bar}
            style={{ animationDelay: `${i * 110}ms` }}
            x={141 + i * 5.4}
            y="137.4"
            width="3.9"
            height="7.2"
            rx="0.5"
          />
        ))}
      </g>
      <path d="M97.6 149.4 L112 132.6 H128 L113.6 149.4 Z" fill="#fff" opacity="0.045" />

      {PORTS.map((x, i) => (
        <g key={x}>
          <rect x={x} y="133.5" width="23" height="14" rx="3.6" fill="#303034" stroke="#000" />
          <rect x={x + 2.2} y="135.7" width="18.6" height="9.6" rx="2.2" fill="#09090a" />
          {[0, 1, 2, 3, 4].map((pin) => (
            <circle key={pin} cx={x + 5.5 + pin * 3} cy="140.5" r="0.75" fill="#6a6a70" />
          ))}
          <text className={css.label} x={x + 11.5} y="152.2" textAnchor="middle">
            {i + 1}
          </text>
        </g>
      ))}

      {VENTS.map((y) => (
        <g key={y}>
          <path d={`M128 ${y} H192`} stroke="#000" strokeWidth="0.8" opacity="0.3" />
          <path d={`M128 ${y + 0.6} H192`} stroke="#fff" strokeWidth="0.4" opacity="0.35" />
        </g>
      ))}
      <text className={css.brand} x="78" y="162.3">
        C-NET
      </text>
      <text className={css.model} x="242" y="162" textAnchor="end">
        PARTY DECK
      </text>

      <rect x="80" y="165" width="24" height="3.6" rx="1" fill="#131314" />
      <rect x="216" y="165" width="24" height="3.6" rx="1" fill="#131314" />
    </svg>
  )
}
