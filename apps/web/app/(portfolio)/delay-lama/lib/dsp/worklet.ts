/*
 * The AudioWorklet that runs the MonkSynth port. scripts/build-monk-worklet.ts bundles this file
 * into public/delay-lama/monk-worklet.js, which the page loads with audioWorklet.addModule.
 * (Uses MIT-licensed MonkSynth code, Copyright (c) 2026 Jonathan Taylor; see ../../LICENSE.)
 */
import { MonkShell, type TimedEvent } from "./shell"

declare const sampleRate: number
declare const currentFrame: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
  constructor()
}
declare function registerProcessor(
  name: string,
  ctor: new (
    options: never
  ) => AudioWorkletProcessor & {
    process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean
  }
): void

type InMessage = { type: "events"; events: TimedEvent[] } | { type: "clear" } | { type: "stop" }

/** How often (frames) the page is told the synth's state, for the monk and the meter. */
const REPORT_EVERY = 1024

class MonkProcessor extends AudioWorkletProcessor {
  private shell = new MonkShell(sampleRate)
  private sinceReport = 0
  private alive = true
  private lastActive = false

  constructor(options?: { processorOptions?: { events?: TimedEvent[] } }) {
    super()
    // Frames in events are absolute (the context's currentFrame); the shell counts from zero.
    const origin = currentFrame
    // Events given at construction are there before the first block, which an offline render
    // needs: it may run to the end before a posted message is delivered.
    const first = options?.processorOptions?.events
    if (first)
      this.shell.schedule(first.map((e) => ({ frame: Math.max(0, e.frame), event: e.event })))
    this.port.onmessage = (msg: MessageEvent<InMessage>) => {
      const data = msg.data
      if (data.type === "stop") {
        this.alive = false
      } else if (data.type === "clear") {
        this.shell.clearPending()
      } else if (data.type === "events") {
        this.shell.schedule(
          data.events.map((e) => ({ frame: Math.max(0, e.frame - origin), event: e.event }))
        )
      }
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0]
    if (!out || out.length === 0) return this.alive
    const left = out[0]
    const right = out[1] ?? out[0]
    this.shell.process(left, right, left.length)

    this.sinceReport += left.length
    const active = this.shell.noteActive()
    if (this.sinceReport >= REPORT_EVERY || active !== this.lastActive) {
      this.sinceReport = 0
      this.lastActive = active
      this.port.postMessage(this.shell.state())
    }
    return this.alive
  }
}

registerProcessor("monk-synth", MonkProcessor)
