"use client"

import { motion, useReducedMotion } from "framer-motion"
import type { Tone } from "./display"

const FILL: Record<Tone, string> = {
  ok: "bg-gc-ink",
  warn: "bg-yellow-500",
  bad: "bg-accent-red-60",
  none: "bg-gc-bevel-light",
}
const SPRING = { type: "spring", stiffness: 80, damping: 20 } as const

/** A thin meter. `secondary` is a second share drawn after the first, in amber. */
export function Bar({
  value,
  secondary = 0,
  tone,
}: Readonly<{ value: number; secondary?: number; tone: Tone }>) {
  const still = useReducedMotion()
  const v = Math.max(0, Math.min(100, value))
  const s = Math.max(0, Math.min(100 - v, secondary))
  return (
    <div className="relative mt-1 h-1 w-full overflow-hidden rounded-full bg-gc-surface-hover">
      <motion.div
        className={`absolute inset-y-0 left-0 ${FILL[tone]}`}
        initial={false}
        animate={{ width: `${v}%` }}
        transition={still ? { duration: 0 } : SPRING}
      />
      {s > 0 ? (
        <motion.div
          className="absolute inset-y-0 bg-yellow-500/70"
          initial={false}
          animate={{ left: `${v}%`, width: `${s}%` }}
          transition={still ? { duration: 0 } : SPRING}
        />
      ) : null}
    </div>
  )
}
