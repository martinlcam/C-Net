import type { JackboxStatus } from "@/lib/jackbox-api"

/*
 * Full screen for the shelf's screen: the F key, and going full screen once when a box is
 * picked. The stream frame has no fullscreen permission of its own (docs/jackbox.md, "Frame
 * policy"); it is always the shelf that fullscreens the element around the frame.
 *
 * F reaches the shelf only while the shelf's document has focus. Once the stream frame has been
 * clicked, its key presses go to the stream's own document, on another origin, and the shelf
 * never sees them. Esc still leaves full screen there, as the browser handles it itself; a click
 * anywhere on the shelf outside the picture gives F back.
 */

type KeyLike = Pick<
  KeyboardEvent,
  "key" | "ctrlKey" | "metaKey" | "altKey" | "repeat" | "isComposing" | "defaultPrevented"
> & { target: unknown }

/** Text fields, selects and editable regions keep their F. */
export function isTypingTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false
  const el = target as { tagName?: unknown; isContentEditable?: unknown; type?: unknown }
  if (el.isContentEditable === true) return true
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : ""
  if (tag === "TEXTAREA" || tag === "SELECT") return true
  if (tag !== "INPUT") return false
  // Inputs that take no typing (a checkbox, a button) do not need F.
  const type = typeof el.type === "string" ? el.type.toLowerCase() : "text"
  return !["button", "checkbox", "radio", "range", "reset", "submit", "color", "file"].includes(
    type
  )
}

/** A plain F press meant for the page: no modifier (Ctrl+F is find), no held-down repeat. */
export function isFullscreenKey(e: KeyLike): boolean {
  if (e.defaultPrevented || e.repeat || e.isComposing) return false
  if (e.ctrlKey || e.metaKey || e.altKey) return false
  if (e.key !== "f" && e.key !== "F") return false
  return !isTypingTarget(e.target)
}

/** Full screen on this element, or nothing: no fallback, no error (iPhone Safari has none). */
export function enterFullscreen(el: HTMLElement | null): void {
  if (!el?.requestFullscreen || !document.fullscreenEnabled) return
  if (document.fullscreenElement === el) return
  el.requestFullscreen().catch(() => {})
}

/*
 * Going full screen on a pick is skipped for anyone who asks for reduced motion: the whole
 * screen changing at once (and the browser's own zoom into it) is the kind of jump they opt out
 * of. F and the button still do it for them when they ask.
 */
export function autoFullscreenWanted(): boolean {
  if (typeof window === "undefined" || !document.fullscreenEnabled) return false
  return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
}

/*
 * The status the page shows while a pick is on its way: starting, with the picked pack, until
 * the machine's own status has moved off idle. The screen has to be on the page in the click
 * itself to go full screen there, before the start call has even been answered.
 */
export function withPick(status: JackboxStatus | null, pick: string | null): JackboxStatus | null {
  if (!status || !pick || status.state !== "idle") return status
  return { ...status, state: "starting", pack: pick, canStart: false, canStop: false }
}
