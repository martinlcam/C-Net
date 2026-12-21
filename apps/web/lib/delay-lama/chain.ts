/*
 * The worklet's signal chain, kept apart so the tests render exactly what it plays: the monk,
 * then the reverb as a send on him alone, then the kick and bass added after, so they stay dry.
 * Every part is sample-accurate and keyed to absolute frames, so the live loop and the offline
 * export give the same samples for the same events.
 */

import { type BackingEvent, BackingSynth } from "./backing"
import { MonkProcessor, type OutputChange, type TimelineEvent } from "./processor"
import { Reverb, type ReverbSettings } from "./reverb"

export class LamaChain {
  readonly monk: MonkProcessor
  readonly reverb: Reverb
  readonly backing: BackingSynth

  constructor(sampleRate: number, params?: readonly number[], reverb?: Partial<ReverbSettings>) {
    this.monk = new MonkProcessor(sampleRate, params)
    this.reverb = new Reverb(sampleRate)
    if (reverb) this.reverb.set(reverb)
    this.backing = new BackingSynth(sampleRate)
  }

  schedule(events: readonly TimelineEvent[], backing: readonly BackingEvent[] = []): void {
    for (const ev of events) this.monk.schedule(ev)
    for (const ev of backing) this.backing.schedule(ev)
  }

  clearScheduled(): void {
    this.monk.clearScheduled()
    this.backing.clearScheduled()
  }

  allOff(): void {
    this.monk.allNotesOff()
    this.backing.allOff()
  }

  /** Render n frames from absolute frame startFrame; returns the monk's output changes. */
  process(outL: Float32Array, outR: Float32Array, n: number, startFrame = 0): OutputChange[] {
    const changes = this.monk.process(outL, outR, n, startFrame)
    this.reverb.process(outL, outR, n)
    this.backing.process(outL, outR, n, startFrame)
    return changes
  }
}
