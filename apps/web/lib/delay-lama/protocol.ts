/*
 * What the page and the AudioWorklet (worklet.ts) say to each other. Kept apart from the
 * worklet, whose module registers the processor when it loads.
 */

import type { BackingEvent } from "./backing"
import type { OutputChange, TimelineEvent } from "./processor"
import type { ReverbSettings } from "./reverb"

export const WORKLET_NAME = "monksynth"
export const WORKLET_URL = "/delay-lama/monksynth-worklet.js"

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

export type WorkletReply = { type: "out"; frame: number; changes: OutputChange[] }
