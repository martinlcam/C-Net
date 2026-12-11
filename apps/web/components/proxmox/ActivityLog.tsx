"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import type { ActivityItem } from "./live"

function ago(ts: number, now: number): string {
  const s = Math.max(0, Math.round((now - ts) / 1000))
  if (s < 60) return `${s} s ago`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} d ago`
}

/** The mark before each entry: a pulse while running, a square when it failed, a dot otherwise. */
function Mark({ state, still }: Readonly<{ state: ActivityItem["state"]; still: boolean }>) {
  if (state === "running") {
    return (
      <span className="relative flex h-2.5 w-2.5 items-center justify-center">
        {!still ? (
          <motion.span
            aria-hidden
            className="absolute inset-0 rounded-full bg-gc-ink"
            animate={{ scale: [1, 2.2, 1], opacity: [0.5, 0, 0.5] }}
            transition={{ duration: 1.4, repeat: Number.POSITIVE_INFINITY, ease: "easeOut" }}
          />
        ) : null}
        <span aria-hidden className="relative h-2 w-2 rounded-full bg-gc-ink" />
      </span>
    )
  }
  if (state === "failed") {
    return <span aria-hidden className="h-2 w-2 rounded-sm bg-accent-red-60" />
  }
  return (
    <span
      aria-hidden
      className={`h-2 w-2 rounded-full ${state === "ok" ? "bg-accent-green-60" : "bg-gc-bevel-light"}`}
    />
  )
}

/**
 * What the node has been doing, newest first, in a box that scrolls. Beside the guest cards
 * it takes their height (the list is laid over the box so it never sets it); stacked above
 * them on a narrow screen it keeps a fixed one.
 */
export function ActivityLog({ items, now }: Readonly<{ items: ActivityItem[]; now: number }>) {
  const still = useReducedMotion()
  return (
    <section
      aria-label="Activity log"
      className="relative flex h-56 flex-col overflow-hidden rounded-lg bg-gc-surface lg:h-auto lg:min-h-56"
    >
      <h3 className="flex items-baseline justify-between px-4 pt-3 pb-2 text-gc-ink-soft text-sm">
        <span className="font-medium">Activity</span>
        <span className="text-gc-faint text-xs tabular-nums">
          {items.length === 0 ? "" : `${items.length} entries`}
        </span>
      </h3>
      <div className="relative min-h-0 flex-1">
        <ul
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region has to be reachable by keyboard
          tabIndex={0}
          className="absolute inset-0 overflow-y-auto overscroll-contain px-4 pb-3 text-sm focus-visible:outline-2 focus-visible:outline-gc-ink focus-visible:-outline-offset-2"
        >
          {items.length === 0 ? (
            <li className="py-1 text-gc-faint">Nothing has happened since the node came up.</li>
          ) : null}
          <AnimatePresence initial={false}>
            {items.map((item) => (
              <motion.li
                key={item.key}
                layout={!still}
                initial={still ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="flex items-baseline gap-2 border-gc-surface-hover border-b py-1.5 last:border-b-0"
              >
                <span className="flex h-2.5 w-2.5 shrink-0 items-center justify-center self-center">
                  <Mark state={item.state} still={Boolean(still)} />
                </span>
                <span
                  className={`min-w-0 flex-1 ${item.state === "failed" ? "text-accent-red-70" : "text-gc-ink"}`}
                >
                  {item.text}
                </span>
                <time
                  dateTime={new Date(item.ts).toISOString()}
                  title={new Date(item.ts).toLocaleString()}
                  className="shrink-0 text-gc-faint text-xs tabular-nums"
                >
                  {item.state === "running" ? "now" : ago(item.ts, now)}
                </time>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </div>
    </section>
  )
}
