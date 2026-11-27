"use client"

import { motion } from "framer-motion"
import { LayoutGrid, List } from "lucide-react"
import { useId } from "react"
import { SNAP } from "./dash-page"

export type FileViewMode = "grid" | "list"

const MODES = [
  { id: "list", label: "List view", icon: List },
  { id: "grid", label: "Grid view", icon: LayoutGrid },
] as const

/** List or grid: a black thumb slides to whichever is chosen. */
export function ViewModeToggle({
  value,
  onChange,
}: Readonly<{
  value: FileViewMode
  onChange: (mode: FileViewMode) => void
}>) {
  const group = useId()
  return (
    <fieldset
      className="inline-flex rounded-lg border border-gc-surface-hover bg-gc-surface p-0.5"
      aria-label="View mode"
    >
      {MODES.map(({ id, label, icon: Icon }) => {
        const active = value === id
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            aria-pressed={active}
            title={label}
            className={`relative flex h-8 w-10 items-center justify-center rounded-lg outline-none transition-colors duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)] ${
              active ? "text-gc-paper" : "text-gc-ink-soft hover:text-gc-ink"
            }`}
          >
            {active && (
              <motion.span
                layoutId={`${group}-thumb`}
                className="absolute inset-0 rounded-lg bg-gc-ink"
                transition={{ duration: 0.3, ease: SNAP }}
              />
            )}
            <Icon className="relative size-4" aria-hidden="true" />
          </button>
        )
      })}
    </fieldset>
  )
}

const STORAGE_KEY = "cnet.files.viewMode"

export function readFileViewMode(): FileViewMode {
  if (typeof window === "undefined") return "grid"
  const stored = localStorage.getItem(STORAGE_KEY)
  return stored === "list" ? "list" : "grid"
}

export function persistFileViewMode(mode: FileViewMode) {
  localStorage.setItem(STORAGE_KEY, mode)
}
