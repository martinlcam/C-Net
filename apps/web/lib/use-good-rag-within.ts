"use client"

import { type RefObject, useEffect, useRef } from "react"

// Paragraphs and list items short enough to sit on one line have no rag to set
const MIN_WORDS = 8

/**
 * Hands every paragraph, list item and caption inside the returned ref to good-rag, which sets their
 * line breaks close to a rectangle and sets them again when their width changes. For a block
 * of prose whose text never changes after it renders.
 */
export function useGoodRagWithin<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null)

  useEffect(() => {
    const root = ref.current
    if (!root) return
    let alive = true
    const stops: Array<() => void> = []

    // the same module good-rag/react loads, so both share one registry
    import("good-rag").then((mod) => {
      if (!alive) return
      // the file sets window.GoodRag; its CommonJS export is the same object when bundled
      const goodRag = mod.default ?? (window as unknown as { GoodRag: typeof mod.default }).GoodRag
      for (const el of root.querySelectorAll<HTMLElement>("p, li, figcaption")) {
        // typeset math has fonts and boxes of its own that good-rag cannot measure
        if (el.closest("pre") || el.querySelector("p, ul, ol, .katex")) continue
        if ((el.textContent ?? "").trim().split(/\s+/).length < MIN_WORDS) continue
        stops.push(goodRag.register(el, null, {}, "js"))
      }
    })

    return () => {
      alive = false
      for (const stop of stops) stop()
    }
  }, [])

  return ref
}
