"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { type CSSProperties, type ReactNode, useRef } from "react"
import { useDevicePixel } from "@/lib/use-device-pixel"
import { RailArt, type RailArtName, RailRowArt } from "./RailArt"
import { caption, cell, SNAP } from "./sheet-styles"

export { caption, cell, SNAP }

/*
 * The tracks are sized exactly as the hero sizes its own, snapped to whole
 * device pixels, or the lines would land a pixel or two off the hero's.
 */
const tracks = {
  "--sh-dp": "1px",
  // how far the rail lines climb into the masthead: to its rule on the right,
  // and only to the photo's bottom edge on the left
  "--sh-reach": "29px",
  "--sh-reach-left": "3px",
  "--sh-rail": "round(down, 6cqw, var(--sh-dp))",
  "--sh-col":
    "round(down, calc((100cqw - 2 * var(--sh-rail) - 5 * var(--sh-dp)) / 4), var(--sh-dp))",
} as CSSProperties

type SheetProps = {
  id: string
  /** Names the section when it has no `SheetTitle` (which names it otherwise). */
  label?: string
  /** Tailwind row tracks for the wide layout, e.g. `lg:grid-rows-[96px_auto]`. */
  rows: string
  /**
   * The sheet sits directly under the masthead, so its rail lines climb up to
   * meet it. A list also sends up lines between the columns: `[3]` is the
   * line after the third column, for a top row split there.
   */
  first?: boolean | number[]
  children: ReactNode
}

/**
 * One sheet of white boxes sharing black hairlines, on the hero's own grid
 * (two 6% rails around four equal columns) so its column lines carry on down
 * the page: the boxes are grid cells and the lines are the gap showing the
 * black behind them. Below the `lg` breakpoint the boxes stack in one column.
 */
export function Sheet({ id, label, rows, first = false, children }: Readonly<SheetProps>) {
  const sheet = useRef<HTMLDivElement>(null)
  useDevicePixel(sheet, "--sh-dp")

  // data-catwalk: each box's bottom edge is a line bugcat can stand on (see BugcatWalker)
  return (
    <section
      id={id}
      aria-label={label}
      aria-labelledby={label ? undefined : `${id}-title`}
      className="@container scroll-mt-4"
    >
      <div
        ref={sheet}
        style={tracks}
        data-catwalk="lines"
        className={`relative grid gap-(--sh-dp) border-b border-gc-ink bg-gc-ink text-gc-ink lg:grid-cols-[var(--sh-rail)_repeat(4,var(--sh-col))_auto] ${rows}`}
      >
        {first && (
          <>
            {/* as on the landing page: the left line only meets the photo above
                it, the right one climbs to the masthead's rule */}
            <span
              aria-hidden="true"
              className="absolute -top-(--sh-reach-left) left-(--sh-rail) hidden h-(--sh-reach-left) w-(--sh-dp) bg-gc-ink lg:block"
            />
            <span
              aria-hidden="true"
              className="absolute -top-(--sh-reach) left-[calc(var(--sh-rail)+4*var(--sh-col)+4*var(--sh-dp))] hidden h-(--sh-reach) w-(--sh-dp) bg-gc-ink lg:block"
            />
            {Array.isArray(first) &&
              first.map((n) => (
                <span
                  key={n}
                  aria-hidden="true"
                  style={{
                    left: `calc(var(--sh-rail) + ${n} * var(--sh-col) + ${n} * var(--sh-dp))`,
                  }}
                  className="absolute -top-(--sh-reach) hidden h-(--sh-reach) w-(--sh-dp) bg-gc-ink lg:block"
                />
              ))}
          </>
        )}
        {children}
      </div>
    </section>
  )
}

type SheetTitleProps = {
  /** The section's id; the heading takes `${id}-title`. */
  id: string
  title: string
  /** The small caption in the middle of the strip. */
  note?: string
  /** The small number in the strip's top-right corner. */
  index?: string
  /** The heading level: `h1` when the strip titles the whole page. */
  as?: "h1" | "h2"
  /** Something to stand on the strip's bottom line in place of a note. */
  children?: ReactNode
}

/** The sheet's top strip: one box across all four columns. */
export function SheetTitle({
  id,
  title,
  note,
  index,
  as: Heading = "h2",
  children,
}: Readonly<SheetTitleProps>) {
  return (
    <div
      // with nothing else in the strip, the title sits in the middle of it
      className={`${cell} flex justify-between px-6 py-4 lg:col-start-2 lg:col-span-4 lg:row-start-1 ${
        note || index || children ? "items-end" : "items-center"
      }`}
    >
      <Heading id={`${id}-title`} className="text-5xl font-bold leading-none tracking-tight">
        {title}
      </Heading>
      {note && (
        <p className={`${caption} absolute bottom-3 left-[calc(50%+12px)] hidden lg:block`}>
          {note}
        </p>
      )}
      {children}
      {index && <p className={`${caption} absolute top-3 right-3 hidden lg:block`}>{index}</p>}
    </div>
  )
}

type RevealProps = {
  children: ReactNode
  /** Seconds to wait, for staggering siblings. */
  delay?: number
  className?: string
}

/** Fades its content up into place the first time it scrolls into view. */
export function Reveal({ children, delay = 0, className }: Readonly<RevealProps>) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ duration: 0.3, ease: SNAP, delay }}
    >
      {children}
    </motion.div>
  )
}

type SheetRailsProps = {
  /** Tailwind row span covering every row of the sheet, e.g. `lg:row-span-2`. */
  span: string
  /** Which arrangement of blocks and shapes stands in the rails. */
  art: RailArtName
}

/** The two 6% rails either side of the columns, dressed with one arrangement. */
export function SheetRails({ span, art }: Readonly<SheetRailsProps>) {
  return (
    <>
      <div
        className={`${cell} hidden lg:block lg:col-start-1 lg:row-start-1 ${span}`}
        aria-hidden="true"
      >
        <RailArt name={art} side="left" />
      </div>
      <div
        className={`${cell} hidden lg:block lg:col-start-6 lg:row-start-1 ${span}`}
        aria-hidden="true"
      >
        <RailArt name={art} side="right" />
      </div>
      <RailRowArt name={art} side="left" />
      <RailRowArt name={art} side="right" />
    </>
  )
}

/** Swaps its content with a short rise, so a change of state is seen. */
export function Swap({ id, children }: Readonly<{ id: string; children: ReactNode }>) {
  const reduce = useReducedMotion()
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={id}
        className="flex items-center gap-2"
        initial={reduce ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduce ? undefined : { opacity: 0, y: -6 }}
        transition={{ duration: 0.15, ease: SNAP }}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  )
}
