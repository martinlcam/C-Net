"use client"

import { useSyncExternalStore } from "react"

/* Whether a media query matches, kept up to date; false on the server and before hydration. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query)
      m.addEventListener("change", onChange)
      return () => m.removeEventListener("change", onChange)
    },
    () => window.matchMedia(query).matches,
    () => false
  )
}

/** a finger rather than a mouse: bigger rows, keys and buttons, and long-press to delete */
export const useCoarse = () => useMedia("(pointer: coarse)")
