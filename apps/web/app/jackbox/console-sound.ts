import { type ConsolePhase, INSERT_MS } from "./console-phase"

/*
 * The console's sounds: which clip goes with which moment of the animation, and whether it may
 * be heard at all. The clips are recordings (docs/jackbox.md says whose), never made up in
 * code. Everything here is plain logic; use-console-sound.ts does the playing.
 */

export type Sound = "insert" | "latch" | "ready" | "eject" | "refused" | "key"

export const SOUNDS: readonly Sound[] = ["insert", "latch", "ready", "eject", "refused", "key"]

export const soundFile = (sound: Sound) => `/jackbox/sounds/${sound}.mp3`

/** Of 1: these are small sounds beside a party game, not over it. */
export const SOUND_VOLUME = 0.4

/**
 * The clip for the console going from one phase to the next, or null when that makes no sound.
 * With reduced motion the box does not travel, so only its click home is heard.
 */
export function soundFor(from: ConsolePhase, to: ConsolePhase, reduce = false): Sound | null {
  if (from === to || from === "unknown") return null
  switch (to) {
    case "seating":
      return reduce ? null : "insert"
    case "latching":
      return "latch"
    // Only a boot this page saw end: a machine found ready says nothing.
    case "ready":
      return from === "booting" || from === "latching" ? "ready" : null
    case "ejecting":
      return "eject"
    case "rejecting":
    case "fault":
      return "refused"
    default:
      return null
  }
}

/**
 * How long after its phase begins a clip is played, in ms. The slide is heard in the middle of
 * the slow push, as the box goes past the slot's front wall, not as the push starts; it is
 * not played at all if the push is cut short (a refused start). The rest sound at once.
 */
export function soundDelay(sound: Sound, reduce = false): number {
  return sound === "insert" && !reduce ? INSERT_MS.slideSound : 0
}

export type Hearing = {
  muted: boolean
  /** This visitor has clicked or pressed a key on the page: a browser lets sound play then. */
  unlocked: boolean
  /** The game's own picture and sound are up: nothing of the console's plays over them. */
  streaming: boolean
}

export const mayPlay = ({ muted, unlocked, streaming }: Hearing) => unlocked && !muted && !streaming

export const MUTE_KEY = "jbx-console-muted"

type Store = Pick<Storage, "getItem" | "setItem">

/** Sound is on until someone turns it off; a browser that keeps nothing keeps it on. */
export function readMuted(store: Store | null | undefined): boolean {
  try {
    return store?.getItem(MUTE_KEY) === "1"
  } catch {
    return false
  }
}

export function writeMuted(store: Store | null | undefined, muted: boolean): void {
  try {
    store?.setItem(MUTE_KEY, muted ? "1" : "0")
  } catch {
    // Private windows may refuse: the choice then lasts as long as the page.
  }
}
