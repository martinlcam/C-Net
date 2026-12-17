"use client"

import { motion, useReducedMotion, useScroll } from "framer-motion"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"
import type { RailArtName } from "./RailArt"
import { caption, cell, Reveal, Sheet, SheetRails } from "./Sheet"

type Props = {
  id: string
  back: { href: string; label: string }
  /** The line under the title: who and when. */
  byline: string
  title: string
  /** Which arrangement stands in the side rails. */
  art: RailArtName
  /** The whole box for the page to lay out, instead of one centred column of text. */
  wide?: boolean
  children: ReactNode
}

/**
 * A long read on the sheet: one box across all four columns holding a
 * centred column of text, with a thin bar along the top of the window that
 * fills as the page is read.
 */
export function ArticleSheet({
  id,
  back,
  byline,
  title,
  art,
  wide = false,
  children,
}: Readonly<Props>) {
  const reduce = useReducedMotion()
  const { scrollYProgress } = useScroll()

  return (
    <>
      {!reduce && (
        <motion.div
          className="fixed inset-x-0 top-0 z-50 h-[3px] origin-left bg-gc-heat-2"
          style={{ scaleX: scrollYProgress }}
          aria-hidden="true"
        />
      )}
      <Sheet id={id} rows="lg:grid-rows-[auto]" first>
        <SheetRails span="lg:row-span-1" art={art} />
        <article
          className={`${cell} px-6 py-14 md:py-20 lg:col-start-2 lg:col-span-4 lg:row-start-1`}
        >
          <div className={wide ? "lg:px-6" : "mx-auto max-w-2xl"}>
            <Reveal className={wide ? "max-w-4xl" : undefined}>
              <Link
                href={back.href}
                className="group/back mb-10 inline-flex items-center gap-1.5 rounded-lg py-1 pr-3 text-sm text-gc-faint outline-none transition-colors duration-150 ease-snap hover:text-gc-ink focus-visible:text-gc-ink"
              >
                <ArrowLeft
                  className="size-4 transition-transform duration-150 ease-snap group-hover/back:-translate-x-0.5"
                  aria-hidden="true"
                />
                {back.label}
              </Link>
              <header className="mb-12">
                <h1
                  id={`${id}-title`}
                  className="text-4xl font-bold leading-[1.05] tracking-tight md:text-5xl"
                >
                  {title}
                </h1>
                <p className={`${caption} mt-5`}>{byline}</p>
              </header>
            </Reveal>
            {children}
          </div>
        </article>
      </Sheet>
    </>
  )
}
