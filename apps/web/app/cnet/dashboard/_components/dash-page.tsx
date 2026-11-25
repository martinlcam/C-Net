"use client"

import { motion, useReducedMotion } from "framer-motion"
import { Search } from "lucide-react"
import { type ReactNode, useId } from "react"
import { Spinner } from "@/components/Spinner"

/* the site's motion curve, for framer-motion (see --ease-snap) */
export const SNAP = [0.22, 1, 0.36, 1] as const
/* the small spaced mono used for captions across the dashboard */
export const caption = "font-mono text-[11px] uppercase tracking-[0.08em] text-gc-faint"

type Props = {
  title: string
  /** The small line over the title: where this page sits. */
  note?: string
  /** Buttons and fields that act on the whole page. */
  actions?: ReactNode
  /** Leave the body unpadded, for content that draws its own boxes edge to edge. */
  flush?: boolean
  children: ReactNode
}

/**
 * One dashboard page: a quiet title row, then the page's content rising in
 * beneath it. Nothing is boxed in hard lines; sections are soft grey cards.
 */
export function DashPage({ title, note, actions, flush = false, children }: Props) {
  const reduce = useReducedMotion()
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-8 pt-8 pb-6">
        <div>
          {note && <p className={`${caption} mb-2`}>{note}</p>}
          <h1 className="font-semibold text-3xl leading-none tracking-tight">{title}</h1>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <motion.div
        className={flush ? "flex-1" : "flex-1 px-8 pb-8"}
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: SNAP }}
      >
        {children}
      </motion.div>
    </div>
  )
}

/** A quiet message for a page or box with nothing in it. */
export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-16 text-center text-gc-faint text-sm">{children}</div>
}

/** The page is waiting on its data. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-gc-faint text-sm">
      <Spinner size={28} className="text-gc-ink" />
      {label}
    </div>
  )
}

/** Something failed; said plainly, in a soft red card. */
export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-lg bg-accent-red-10 px-4 py-3 text-accent-red-80 text-sm">
      {children}
    </div>
  )
}

/* a soft grey card: the dashboard's basic container */
export const card = "rounded-lg bg-gc-surface"

/** A row of soft cards with air between them. Give each child the `card` class. */
export function Boxes({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`grid gap-3 px-8 pb-6 ${className}`}>{children}</div>
}

type TabsProps<T extends string> = {
  tabs: { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
  /** Something to fill the rest of the strip, e.g. a search field. */
  trailing?: ReactNode
}

/** A pill of tabs; a white thumb slides to the chosen one. */
export function Tabs<T extends string>({ tabs, value, onChange, trailing }: TabsProps<T>) {
  const group = useId()
  return (
    <div className="flex flex-wrap items-center gap-3 px-8 pb-6">
      <div role="tablist" className="inline-flex rounded-lg bg-gc-surface p-1">
        {tabs.map((tab) => {
          const active = tab.id === value
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(tab.id)}
              className={`relative h-9 rounded-md px-4 text-sm outline-none transition-colors duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)] ${
                active ? "text-gc-ink" : "text-gc-faint hover:text-gc-ink"
              }`}
            >
              {active && (
                <motion.span
                  layoutId={`${group}-tab`}
                  className="absolute inset-0 rounded-md bg-gc-paper shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                  transition={{ duration: 0.3, ease: SNAP }}
                />
              )}
              <span className="relative">{tab.label}</span>
            </button>
          )
        })}
      </div>
      {trailing}
    </div>
  )
}

type SearchStripProps = {
  id?: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  /** Stands at the right end of the row. */
  children?: ReactNode
  /** Give the row its own padding (off when it sits inside another row). */
  ruled?: boolean
}

/** A soft, rounded search field that fills the row it is in. */
export function SearchStrip({
  id,
  value,
  onChange,
  placeholder,
  children,
  ruled = true,
}: SearchStripProps) {
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-3 ${ruled ? "px-8 pb-6" : ""}`}>
      <label className="relative flex min-w-0 flex-1 items-center">
        <span className="sr-only">{placeholder}</span>
        <Search
          className="pointer-events-none absolute left-4 size-4 text-gc-faint"
          aria-hidden="true"
        />
        <input
          id={id}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="h-11 w-full rounded-lg border border-transparent bg-gc-surface pr-4 pl-11 text-gc-ink text-sm outline-none transition-[border-color,background-color,box-shadow] duration-150 ease-snap placeholder:text-gc-faint focus:border-gc-surface-hover focus:bg-gc-paper focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"
        />
      </label>
      {children}
    </div>
  )
}
