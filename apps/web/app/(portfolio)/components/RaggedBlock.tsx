"use client"

import type { ComponentProps } from "react"
import { useGoodRagWithin } from "@/lib/use-good-rag-within"

/** A block whose paragraphs good-rag sets, for server components that cannot call the hook. */
export function RaggedBlock({ className, ...props }: ComponentProps<"div">) {
  const ref = useGoodRagWithin<HTMLDivElement>()
  return <div ref={ref} className={`text-pretty ${className ?? ""}`} {...props} />
}
