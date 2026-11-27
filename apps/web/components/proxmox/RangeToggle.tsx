"use client"

import { LayoutGroup, motion, useReducedMotion } from "framer-motion"

export type Range = "live" | "hour" | "day"

const LABELS: Record<Range, string> = { live: "3 min", hour: "1 h", day: "24 h" }
const ORDER: Range[] = ["live", "hour", "day"]

/** How far back the node charts look; the highlight slides to the chosen span. */
export function RangeToggle({
  value,
  onChange,
}: Readonly<{ value: Range; onChange: (r: Range) => void }>) {
  const still = useReducedMotion()
  return (
    <LayoutGroup id="proxmox-range">
      <div className="flex rounded-full border border-gc-surface-hover p-0.5 text-xs">
        {ORDER.map((r) => {
          const active = r === value
          return (
            <button
              key={r}
              type="button"
              aria-pressed={active}
              aria-label={`Show the ${LABELS[r]} of history`}
              onClick={() => onChange(r)}
              className={`relative rounded-full px-2.5 py-0.5 tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-gc-blue ${active ? "text-gc-paper" : "text-gc-ink-soft hover:text-gc-ink"}`}
            >
              {active ? (
                <motion.span
                  layoutId="pill"
                  aria-hidden
                  className="absolute inset-0 rounded-full bg-gc-ink"
                  transition={
                    still ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 28 }
                  }
                />
              ) : null}
              <span className="relative">{LABELS[r]}</span>
            </button>
          )
        })}
      </div>
    </LayoutGroup>
  )
}
