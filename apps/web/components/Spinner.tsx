"use client"

import { FlickerSpinner } from "flicker-dot"
import { SPINNERS, type SpinnerName } from "./spinner-grids"

type Props = {
  /** Which pattern to play. */
  name?: SpinnerName
  /** Size in px. */
  size?: number
  /** Said to screen readers. Leave empty when text beside it already says it. */
  label?: string
  className?: string
}

/**
 * The site's loading spinner: a flip-dot pattern from the Flicker gallery.
 * It takes the colour of the text around it, so it works on a dark button
 * and on the page alike; its unlit dots are the same colour, faint.
 */
export function Spinner({ name = "loading", size = 20, label = "", className }: Readonly<Props>) {
  return (
    <span
      className={`inline-flex flex-none ${className ?? ""}`}
      aria-hidden={label ? undefined : true}
    >
      <FlickerSpinner
        grids={SPINNERS[name]}
        size={size}
        onColor="currentColor"
        offColor="color-mix(in srgb, currentColor 16%, transparent)"
        title={label || "Loading"}
      />
    </span>
  )
}
