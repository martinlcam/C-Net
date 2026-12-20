"use client"

import { motion, useInView, useReducedMotion } from "framer-motion"
import { useEffect, useRef, useState } from "react"
import { SNAP } from "./Sheet"

const mono = "font-mono text-[10px] uppercase tracking-[0.14em] text-gc-faint"

/* each meter rests at `value` and wanders by up to `swing` either side: disk
   barely moves, cpu jumps about */
const METERS = [
  { label: "tank", value: 62, swing: 1, fill: "bg-gc-heat-2" },
  { label: "cpu", value: 34, swing: 16, fill: "bg-gc-blue" },
  { label: "ram", value: 71, swing: 5, fill: "bg-gc-heat-2" },
  { label: "media", value: 48, swing: 3, fill: "bg-gc-green" },
]
const TICK_MS = 1400

/** C-Net: the dashboard's meters, filling as they scroll into view and then
 *  ticking over like live readings for as long as they are on screen. */
export function DashboardVisual() {
  const reduce = useReducedMotion()
  const root = useRef<HTMLDivElement>(null)
  const seen = useInView(root, { once: true })
  const onScreen = useInView(root)
  const [readings, setReadings] = useState(() => METERS.map((meter) => meter.value))

  useEffect(() => {
    if (reduce || !onScreen) return
    const timer = window.setInterval(() => {
      setReadings(
        METERS.map((meter) => Math.round(meter.value + (Math.random() * 2 - 1) * meter.swing))
      )
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [reduce, onScreen])

  return (
    <div ref={root} className="flex h-full flex-col justify-center gap-3.5 px-6">
      {METERS.map((meter, index) => (
        <div key={meter.label} className="flex items-center gap-3">
          <span className={`${mono} w-11`}>{meter.label}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-gc-surface-hover">
            <motion.span
              className={`block h-full rounded-full ${meter.fill}`}
              initial={reduce ? false : { width: 0 }}
              animate={{ width: seen || reduce ? `${readings[index]}%` : 0 }}
              transition={{ duration: 0.3, ease: SNAP }}
            />
          </span>
          <span className={`${mono} w-7 text-right tabular-nums`}>{readings[index]}%</span>
        </div>
      ))}
    </div>
  )
}

/* the 33-hole English board: a 7x7 grid without its four 2x2 corners */
const HOLES = Array.from({ length: 49 }, (_, i) => ({ col: i % 7, row: Math.floor(i / 7) })).filter(
  ({ col, row }) => (col > 1 && col < 5) || (row > 1 && row < 5)
)
const STEP = 16
const at = (n: number) => 12 + n * STEP

/** BFIDA: one peg jumping its neighbour into the empty centre, and back. */
export function PegVisual() {
  const reduce = useReducedMotion()
  const jump = { duration: 0.3, ease: SNAP, repeat: Number.POSITIVE_INFINITY, repeatDelay: 1.1 }
  return (
    <svg viewBox="0 0 120 120" className="mx-auto h-full py-4" aria-hidden="true">
      {HOLES.map(({ col, row }) => {
        const jumper = col === 3 && row === 1
        const jumped = col === 3 && row === 2
        const centre = col === 3 && row === 3
        return (
          <g key={`${col}-${row}`}>
            <circle cx={at(col)} cy={at(row)} r={2} className="fill-gc-bevel-light" />
            {jumper && (
              <motion.circle
                cx={at(col)}
                r={5}
                className="fill-gc-heat-2"
                initial={{ cy: at(1) }}
                animate={reduce ? undefined : { cy: at(3) }}
                transition={{ ...jump, repeatType: "reverse" }}
              />
            )}
            {jumped && (
              <motion.circle
                cx={at(col)}
                cy={at(row)}
                r={5}
                className="fill-gc-ink"
                initial={{ opacity: 1 }}
                animate={reduce ? undefined : { opacity: 0 }}
                transition={{ ...jump, repeatType: "reverse" }}
              />
            )}
            {!jumper && !jumped && !centre && (
              <circle cx={at(col)} cy={at(row)} r={5} className="fill-gc-ink" />
            )}
          </g>
        )
      })}
    </svg>
  )
}

/* two periods of each trace, so sliding it one period to the left loops seamlessly */
const PERIOD = 300
function trace(base: number, a: number, k1: number, b: number, k2: number) {
  let d = ""
  for (let x = 0; x <= PERIOD * 2; x += 3) {
    const t = (x / PERIOD) * Math.PI * 2
    const y = base + a * Math.sin(t * k1) + b * Math.sin(t * k2 + 1.3)
    d += `${x === 0 ? "M" : "L"}${x} ${y.toFixed(1)} `
  }
  return d
}
const TRACES = [
  { d: trace(30, 7, 5, 4, 13), stroke: "stroke-gc-heat-2", seconds: 5 },
  { d: trace(60, 9, 3, 3, 17), stroke: "stroke-gc-blue", seconds: 7 },
  { d: trace(90, 5, 7, 5, 11), stroke: "stroke-gc-faint", seconds: 6 },
]

/** Braindance: three EEG traces scrolling past, with the live badge. */
export function EegVisual() {
  const reduce = useReducedMotion()
  return (
    <div className="relative h-full">
      <svg
        viewBox={`0 0 ${PERIOD} 120`}
        preserveAspectRatio="none"
        className="h-full w-full"
        aria-hidden="true"
      >
        {TRACES.map((line) => (
          <motion.path
            key={line.d}
            d={line.d}
            fill="none"
            strokeWidth={1.4}
            vectorEffect="non-scaling-stroke"
            className={line.stroke}
            animate={reduce ? undefined : { x: [0, -PERIOD] }}
            transition={{
              duration: line.seconds,
              ease: "linear",
              repeat: Number.POSITIVE_INFINITY,
            }}
          />
        ))}
      </svg>
      <span
        className={`${mono} absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-gc-paper px-2 py-1`}
      >
        <motion.span
          className="size-1.5 rounded-full bg-gc-green"
          animate={reduce ? undefined : { opacity: [1, 0.25, 1] }}
          transition={{ duration: 1.4, repeat: Number.POSITIVE_INFINITY }}
        />
        live
      </span>
    </div>
  )
}

/* the five vowels' first three formants (Hz), rounded from MonkSynth's table: a e i o u */
const VOWEL_FORMANTS = [
  [280, 600, 2240],
  [450, 800, 2830],
  [800, 1150, 2900],
  [350, 2000, 2800],
  [270, 2140, 2950],
]
const FORMANT_CEIL = 3000

/** Delay Lama: three formant bars sliding between vowels, as the monk sings them. */
export function LamaVisual() {
  const reduce = useReducedMotion()
  const [vowel, setVowel] = useState(0)
  useEffect(() => {
    if (reduce) return
    const timer = window.setInterval(() => setVowel((v) => (v + 1) % VOWEL_FORMANTS.length), 1300)
    return () => window.clearInterval(timer)
  }, [reduce])
  return (
    <div className="flex h-full flex-col justify-center gap-3.5 px-6">
      {VOWEL_FORMANTS[vowel].map((hz, i) => (
        <div key={["F1", "F2", "F3"][i]} className="flex items-center gap-3">
          <span className={`${mono} w-6`}>{["F1", "F2", "F3"][i]}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-gc-surface-hover">
            <motion.span
              className="block h-full rounded-full bg-gc-heat-2"
              animate={{ width: `${(hz / FORMANT_CEIL) * 100}%` }}
              transition={{ duration: 0.3, ease: SNAP }}
            />
          </span>
          <span className={`${mono} w-14 text-right tabular-nums`}>{hz} Hz</span>
        </div>
      ))}
      <span className={`${mono} mt-1 text-center`}>vowel {"aeiou"[vowel]}</span>
    </div>
  )
}
