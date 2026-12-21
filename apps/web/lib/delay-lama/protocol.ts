/*
 * What the page and the AudioWorklet (worklet.ts) say to each other. Kept apart from the
 * worklet, whose module registers the processor when it loads.
 */

import type { BackingEvent } from "./backing"
import type { OutputChange, TimelineEvent } from "./processor"
import type { ReverbSettings } from "./reverb"

export const WORKLET_NAME = "monksynth"
/*
 * Where the bundled worklet is served. The page adds ?v= and the bundle's content hash
 * (audio.ts), so a browser holding an older copy in its cache fetches the new one.
 */
export const WORKLET_PATH = "/delay-lama/monksynth-worklet.js"

/*
 * The language the page and the worklet speak. The page sends it in a hello on start and
 * expects it back; a worklet that answers another, or not at all, is out of date (a cached
 * copy from before a deploy), and the page says so rather than play without the backing.
 * Raise it whenever a message, an option or what the worklet does with one changes.
 */
export const PROTOCOL_VERSION = 2

export type WorkletOptions = {
  params?: number[]
  events?: TimelineEvent[]
  /** the kick and bass under the monk, for an offline render */
  backing?: BackingEvent[]
  /** the reverb's settings from the first frame */
  reverb?: ReverbSettings
}

export type WorkletMessage =
  | { type: "param"; id: number; value: number; frame?: number }
  | { type: "noteOn"; note: number; velocity?: number; frame?: number }
  | { type: "noteOff"; note: number; frame?: number }
  | { type: "events"; events: TimelineEvent[] }
  | { type: "backing"; events: BackingEvent[] }
  | { type: "reverb"; settings: ReverbSettings }
  | { type: "clear" }
  | { type: "allOff" }
  | { type: "state"; values: number[] }
  | { type: "hello"; version: number }

export type WorkletReply =
  | { type: "out"; frame: number; changes: OutputChange[] }
  | { type: "hello"; version: number }
