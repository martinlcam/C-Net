"use client"

import { useGoodRag } from "good-rag/react"
import type { ComponentProps } from "react"

type RaggedPProps = ComponentProps<"p"> & {
  // good-rag keys a paragraph's settings, and any tuning done in its panel, by this name
  name: string
}

/** A paragraph whose line breaks good-rag sets so its rag stays close to a rectangle. */
export function RaggedP({ name, className, ...props }: RaggedPProps) {
  const ref = useGoodRag<HTMLParagraphElement>(name)
  // text-pretty is the calmer first paint, before good-rag has loaded and set the lines
  return <p ref={ref} className={`text-pretty ${className ?? ""}`} {...props} />
}
