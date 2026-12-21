import type { ReactNode } from "react"

/**
 * A short note set beside the part of the page it explains: plain words in the margin, marked by
 * a violet hairline, so it reads as a remark on the instrument rather than a section of its own.
 */
export function Note({
  children,
  className = "",
}: Readonly<{ children: ReactNode; className?: string }>) {
  return (
    <p
      className={`border-gc-violet border-l-2 pl-3 text-gc-ink-soft text-sm leading-relaxed ${className}`}
    >
      {children}
    </p>
  )
}
