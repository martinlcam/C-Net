import type { ReactNode } from "react"

/**
 * A short note set beside the part of the page it explains, so it reads as a remark on the
 * instrument rather than a section of its own. Marked by a violet hairline unless plain.
 */
export function Note({
  children,
  className = "",
  plain = false,
}: Readonly<{ children: ReactNode; className?: string; plain?: boolean }>) {
  return (
    <p
      className={`${plain ? "" : "border-gc-violet border-l-2 pl-3"} text-gc-ink-soft text-sm leading-relaxed ${className}`}
    >
      {children}
    </p>
  )
}
