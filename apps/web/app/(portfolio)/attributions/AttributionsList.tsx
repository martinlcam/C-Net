"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ChevronDown, Search } from "lucide-react"
import { useState } from "react"
import { SNAP } from "../components/Sheet"

export type Attribution = {
  name: string
  version: string
  license: string
  repository?: string
  copyright?: string
  licenseExcerpt?: string
}

/* one package: its license text opens in place, the row's height animating */
function Package({ pkg }: Readonly<{ pkg: Attribution }>) {
  const [open, setOpen] = useState(false)
  const reduce = useReducedMotion()

  return (
    <li className="rounded-lg border border-gc-surface-hover bg-gc-paper p-5 transition-[border-color,box-shadow] duration-150 ease-snap hover:border-gc-bevel-light hover:shadow-[0_1px_3px_rgb(0_0_0/0.06)]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-mono text-sm font-medium text-gc-ink">
          {pkg.repository ? (
            <a
              href={pkg.repository}
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-4 outline-none hover:underline focus-visible:underline"
            >
              {pkg.name}
            </a>
          ) : (
            pkg.name
          )}
          <span className="ml-2 text-gc-faint">{pkg.version}</span>
        </h2>
        <span className="rounded-full bg-gc-surface px-2.5 py-0.5 text-xs text-gc-ink-soft">
          {pkg.license}
        </span>
      </div>

      {pkg.copyright && (
        <p className="mt-2 whitespace-pre-line text-xs text-gc-faint">{pkg.copyright}</p>
      )}

      {pkg.licenseExcerpt && (
        <>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className="mt-3 flex items-center gap-1 rounded-lg text-xs text-gc-faint outline-none transition-colors duration-150 ease-snap hover:text-gc-ink focus-visible:text-gc-ink"
          >
            License
            <ChevronDown
              className={`size-3.5 transition-transform duration-150 ease-snap ${open ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
          <AnimatePresence initial={false}>
            {open && (
              <motion.pre
                className="overflow-hidden whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-gc-faint"
                initial={reduce ? false : { height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={reduce ? undefined : { height: 0, opacity: 0 }}
                transition={{ duration: 0.25, ease: SNAP }}
              >
                <span className="block pt-2">{pkg.licenseExcerpt}</span>
              </motion.pre>
            )}
          </AnimatePresence>
        </>
      )}
    </li>
  )
}

/** The packages, with a box that narrows them down as you type. */
export function AttributionsList({ attributions }: Readonly<{ attributions: Attribution[] }>) {
  const [query, setQuery] = useState("")
  const term = query.trim().toLowerCase()
  const shown = term
    ? attributions.filter(
        (pkg) => pkg.name.toLowerCase().includes(term) || pkg.license.toLowerCase().includes(term)
      )
    : attributions

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <label className="relative flex-1">
          <span className="sr-only">Filter packages</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-gc-faint"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by name or license"
            className="h-12 w-full rounded-lg border border-gc-surface-hover bg-gc-surface/60 pr-4 pl-11 text-base text-gc-ink outline-none transition-[border-color,box-shadow,background-color] duration-150 ease-snap placeholder:text-gc-faint focus:border-gc-ink focus:bg-gc-paper focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"
          />
        </label>
        <output className="text-sm tabular-nums text-gc-faint">
          {shown.length} of {attributions.length}
        </output>
      </div>

      {shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-gc-faint">Nothing matches "{query}".</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {shown.map((pkg) => (
            <Package key={`${pkg.name}@${pkg.version}`} pkg={pkg} />
          ))}
        </ul>
      )}
    </>
  )
}
