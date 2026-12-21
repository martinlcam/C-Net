/*
 * The page's side of the worklet: one AudioContext, made on the first click or key (browsers
 * keep audio silent until a gesture, and the page never starts it before one), and the messages
 * the controls send. Offline renders build their own context with the song in processorOptions.
 */

import type { BackingEvent } from "./backing"
import { DEFAULT_PARAMS, NUM_PARAMS } from "./params"
import type { TimelineEvent } from "./processor"
import {
  WORKLET_NAME,
  WORKLET_URL,
  type WorkletMessage,
  type WorkletOptions,
  type WorkletReply,
} from "./protocol"
import type { ReverbSettings } from "./reverb"

type Listener = (reply: WorkletReply) => void

function workletNode(ctx: BaseAudioContext, options: WorkletOptions): AudioWorkletNode {
  return new AudioWorkletNode(ctx, WORKLET_NAME, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    processorOptions: options,
  })
}

export class DelayLamaAudio {
  ctx: AudioContext | null = null
  private node: AudioWorkletNode | null = null
  private starting: Promise<void> | null = null
  private listeners = new Set<Listener>()

  get running(): boolean {
    return this.node !== null && this.ctx?.state === "running"
  }

  /** Make or wake the context. Call it only from a click, a key or a MIDI message. */
  start(params: readonly number[], reverb?: ReverbSettings): Promise<void> {
    if (this.ctx && this.node) {
      if (this.ctx.state === "suspended") return this.ctx.resume()
      return Promise.resolve()
    }
    this.starting ??= (async () => {
      const ctx = new AudioContext({ latencyHint: "interactive" })
      this.ctx = ctx
      await ctx.audioWorklet.addModule(WORKLET_URL)
      const node = workletNode(ctx, { params: [...params], reverb })
      node.port.onmessage = (e: MessageEvent<WorkletReply>) => {
        for (const l of this.listeners) l(e.data)
      }
      node.connect(ctx.destination)
      this.node = node
      if (ctx.state === "suspended") await ctx.resume()
    })()
    return this.starting
  }

  onReply(l: Listener): () => void {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }

  send(m: WorkletMessage): void {
    this.node?.port.postMessage(m)
  }

  /** The worklet's frame for an AudioContext time. */
  frameAt(time: number): number {
    return Math.round(time * (this.ctx?.sampleRate ?? 48000))
  }

  async close(): Promise<void> {
    this.node?.disconnect()
    this.node = null
    this.starting = null
    const ctx = this.ctx
    this.ctx = null
    if (ctx && ctx.state !== "closed") await ctx.close()
  }
}

/*
 * Render a timeline offline: the parameters and every event go in processorOptions, since an
 * OfflineAudioContext starts rendering before any message to the node could arrive.
 */
export async function renderOffline(
  params: readonly number[],
  events: TimelineEvent[],
  frames: number,
  sampleRate = 48000,
  backing: BackingEvent[] = [],
  reverb?: ReverbSettings
): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: frames, sampleRate })
  await ctx.audioWorklet.addModule(WORKLET_URL)
  const node = workletNode(ctx, {
    params: params.length === NUM_PARAMS ? [...params] : [...DEFAULT_PARAMS],
    events,
    backing,
    reverb,
  })
  node.connect(ctx.destination)
  return ctx.startRendering()
}
