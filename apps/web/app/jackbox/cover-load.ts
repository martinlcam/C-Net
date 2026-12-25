"use client"

import { useEffect, useSyncExternalStore } from "react"
import type { PictureState } from "./cart-cover"

/*
 * The cover pictures the cartridges wear, fetched one at a time and only when wanted: the pack
 * under the pointer or the finger, and the one in the machine. A picture is kept once it has
 * come, decoded, so the cartridge that asks for it later has it at once and nothing changes on
 * it in the air. None is fetched up front: a phone that never picks a pack fetches none.
 */

const states = new Map<string, PictureState>()
/* Held on to, so the browser keeps each decoded picture for as long as the page lives. */
const kept = new Map<string, HTMLImageElement>()
const watchers = new Set<() => void>()

function settle(src: string, state: PictureState): void {
  states.set(src, state)
  for (const tell of watchers) tell()
}

/** Starts fetching a cover picture, once; safe to call on every hover. */
export function preloadCover(src: string | null): void {
  if (!src || states.has(src) || typeof Image === "undefined") return
  states.set(src, "pending")
  const picture = new Image()
  kept.set(src, picture)
  picture.onerror = () => settle(src, "failed")
  picture.onload = () => {
    if (typeof picture.decode !== "function") return settle(src, "ready")
    // Loaded is enough; a picture the browser will not decode ahead of time is still drawn.
    picture.decode().then(
      () => settle(src, "ready"),
      () => settle(src, "ready")
    )
  }
  picture.src = src
}

/** A cover picture that would not draw after all: the drawn label takes over for good. */
export function coverFailed(src: string): void {
  if (states.get(src) !== "failed") settle(src, "failed")
}

function watch(tell: () => void): () => void {
  watchers.add(tell)
  return () => watchers.delete(tell)
}

/** How far the cover picture at `src` has come, fetching it if nothing has yet. */
export function useCoverPicture(src: string | null): PictureState {
  const state = useSyncExternalStore(
    watch,
    () => (src ? (states.get(src) ?? "pending") : "none"),
    () => (src ? "pending" : "none")
  )
  useEffect(() => preloadCover(src), [src])
  return state
}
