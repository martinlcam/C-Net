"use client"

import { motion } from "framer-motion"
import { useId } from "react"
import { SNAP } from "../../components/Sheet"
import type { BoardKind } from "../lib/boards"

type BoardToggleProps = {
  value: BoardKind
  onChange: (kind: BoardKind) => void
  className?: string
}

const OPTIONS: { id: BoardKind; label: string; sub: string }[] = [
  { id: "english", label: "English", sub: "33 holes" },
  { id: "european", label: "European", sub: "37 holes" },
]

/* the dark thumb slides to whichever board is chosen */
export function BoardToggle({ value, onChange, className }: Readonly<BoardToggleProps>) {
  const group = useId()
  return (
    <div
      className={`inline-flex rounded-lg border border-gc-surface-hover bg-gc-surface p-1 ${className ?? ""}`}
      role="tablist"
      aria-label="Board selection"
    >
      {OPTIONS.map((opt) => {
        const active = opt.id === value
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`relative flex flex-col items-center rounded-md px-5 py-1.5 text-sm font-medium leading-tight outline-none transition-colors duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)] ${
              active ? "text-gc-paper" : "text-gc-ink-soft hover:text-gc-ink"
            }`}
          >
            {active && (
              <motion.span
                layoutId={`${group}-thumb`}
                className="absolute inset-0 rounded-md bg-gc-ink"
                transition={{ duration: 0.3, ease: SNAP }}
              />
            )}
            <span className="relative">{opt.label}</span>
            <span
              className={`relative text-[10px] ${active ? "text-gc-bevel-light" : "text-gc-faint"}`}
            >
              {opt.sub}
            </span>
          </button>
        )
      })}
    </div>
  )
}
