/*
 * What tells a gesture meant for a control from one that only passes over it, and keeps what the
 * controls send in the order they sent it. The page's own code, not MonkSynth's.
 */

/** how far a finger moves, in pixels, before it is a drag along a slider or a scroll of the page */
export const TOUCH_SLOP = 6

/*
 * A range input under a finger. Chrome moves a slider to where it is touched as the touch lands,
 * before anyone knows whether the finger is there to drag it or to scroll the page: a swipe up
 * the page that began on the Reverb slider set the reverb to wherever it began, and one on a
 * lane's Level could silence the lane. So a touch's changes are held back until it shows itself:
 * a move along the slider lets them through, a lift without moving is a tap and sets the value,
 * and a move up or down the page (or the browser taking the touch to scroll) drops them. A mouse,
 * a pen or the keyboard changes the value at once, as before.
 *
 * Each call returns the value to set now, or null for none.
 */
export class RangeTouchGate {
  private mode: "free" | "pending" | "drag" | "scroll" = "free"
  private x = 0
  private y = 0
  private held: number | null = null

  down(pointerType: string, x: number, y: number): void {
    this.held = null
    if (pointerType !== "touch") {
      this.mode = "free"
      return
    }
    this.mode = "pending"
    this.x = x
    this.y = y
  }

  /** the input's own change */
  change(value: number): number | null {
    if (this.mode === "free" || this.mode === "drag") return value
    if (this.mode === "pending") this.held = value
    return null
  }

  move(x: number, y: number): number | null {
    if (this.mode !== "pending") return null
    const dx = Math.abs(x - this.x)
    const dy = Math.abs(y - this.y)
    if (dx < TOUCH_SLOP && dy < TOUCH_SLOP) return null
    if (dx > dy) {
      this.mode = "drag"
      const held = this.held
      this.held = null
      return held
    }
    this.mode = "scroll"
    this.held = null
    return null
  }

  /** the pointer lifted: a touch that never moved was a tap */
  up(): number | null {
    const held = this.mode === "pending" ? this.held : null
    this.mode = "free"
    this.held = null
    return held
  }

  /** the browser took the touch, to scroll: nothing it changes from here on counts */
  cancel(): void {
    this.mode = "scroll"
    this.held = null
  }

  /** the finger is off the glass, however the touch went */
  end(): void {
    this.mode = "free"
    this.held = null
  }
}

/*
 * Whether a wheel over a panel control turns it. MonkSynth's controls turn under any wheel, but
 * a plugin window does not scroll and a page does: a wheel scrolling down the page stopped at
 * whichever knob or fader came under the pointer and turned that instead, and under the Delay
 * fader that also cost the demo its own sound. So a control takes the wheel only once it has
 * been pressed or tabbed to; until then the page scrolls.
 */
export function wheelTurns(control: Element, active: Element | null): boolean {
  return control === active
}

/*
 * Runs each send once its own start of the audio has finished and every send before it has gone.
 * Each control used to wait on its own start alone, and those finish in no fixed order while the
 * context is still being made or woken: values arrived shuffled, and a key let go before the
 * worklet had loaded sent its note-off to nothing, then its note-on once loading ended, so the
 * note never stopped.
 */
export class SendQueue {
  private tail: Promise<void> = Promise.resolve()

  /** Run send after started resolves and after everything queued before; a failed start drops it. */
  after(started: Promise<unknown>, send: () => void): void {
    this.tail = this.tail.then(() => started).then(send, () => {})
  }

  /** Run send after everything queued before, without waiting on a start. */
  next(send: () => void): void {
    this.tail = this.tail.then(send, () => {})
  }
}
