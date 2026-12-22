/*
 * The page's side of the worklet: one AudioContext, made on the first click or key (browsers
 * keep audio silent until a gesture, and the page never starts it before one), and the messages
 * the controls send. Offline renders build their own context with the song in processorOptions.
 *
 * On start the page says hello with its PROTOCOL_VERSION; the worklet answers with its own. A
 * worklet that answers another, or nothing within HELLO_TIMEOUT_MS, is out of date, and the
 * engine listeners hear "stale", so the page can ask for a reload.
 */

import type { BackingEvent } from "./backing"
import { DEFAULT_PARAMS, NUM_PARAMS } from "./params"
import type { TimelineEvent } from "./processor"
import {
  PROTOCOL_VERSION,
  WORKLET_NAME,
  WORKLET_PATH,
  type WorkletMessage,
  type WorkletOptions,
  type WorkletReply,
} from "./protocol"
import type { ReverbSettings } from "./reverb"

type Listener = (reply: WorkletReply & { type: "out" }) => void

/** whether the worklet answered the hello: not yet, with this page's version, or not so */
export type EngineState = "unknown" | "ok" | "stale"
type EngineListener = (state: EngineState) => void

/*
 * The worklet's URL, carrying the bundle's content hash, which next.config.js reads from the
 * built file into DELAY_LAMA_WORKLET_VERSION. The file is served at a fixed path with a max-age,
 * so without it a returning browser would run new page code against its cached old worklet.
 * Outside a Next build (tests, Storybook) there is no hash, and the path goes as it is.
 */
export const WORKLET_URL = process.env.DELAY_LAMA_WORKLET_VERSION
  ? `${WORKLET_PATH}?v=${process.env.DELAY_LAMA_WORKLET_VERSION}`
  : WORKLET_PATH

/** how long the worklet has to answer the hello once the context runs */
export const HELLO_TIMEOUT_MS = 2000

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
  private engineListeners = new Set<EngineListener>()
  engine: EngineState = "unknown"

  get running(): boolean {
    return this.node !== null && this.ctx?.state === "running"
  }

  /** Make or wake the context. Call it only from a click, a key or a MIDI message. */
  start(params: readonly number[], reverb?: ReverbSettings): Promise<void> {
    if (this.ctx && this.node) return this.wake()
    this.starting ??= (async () => {
      const ctx = new AudioContext({ latencyHint: "interactive" })
      this.ctx = ctx
      // asked at once, while the gesture still counts: Safari refuses a resume after an await
      void ctx.resume().catch(() => {})
      await ctx.audioWorklet.addModule(WORKLET_URL)
      const node = workletNode(ctx, { params: [...params], reverb })
      node.port.onmessage = (e: MessageEvent<WorkletReply>) => {
        const reply = e.data
        if (reply.type === "hello") {
          this.setEngine(reply.version === PROTOCOL_VERSION ? "ok" : "stale")
          return
        }
        if (reply.type !== "out") return
        for (const l of this.listeners) l(reply)
      }
      node.connect(ctx.destination)
      this.node = node
      if (ctx.state === "suspended") await ctx.resume()
      node.port.postMessage({ type: "hello", version: PROTOCOL_VERSION } satisfies WorkletMessage)
      // an old worklet ignores the hello, so silence past the timeout means out of date
      setTimeout(() => {
        if (this.node === node && this.engine === "unknown") this.setEngine("stale")
      }, HELLO_TIMEOUT_MS)
    })()
    return this.starting
  }

  /*
   * Resume a context that is not running: suspended, or "interrupted" as iOS leaves it after a
   * call or the screen locking. A touch counts as a gesture only when it lifts, so the page also
   * calls this on every pointerup and touchend, to wake one that a touch's press created asleep.
   */
  wake(): Promise<void> {
    const ctx = this.ctx
    if (!ctx || ctx.state === "running" || ctx.state === "closed") return Promise.resolve()
    return ctx.resume().catch(() => {})
  }

  onReply(l: Listener): () => void {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }

  onEngine(l: EngineListener): () => void {
    this.engineListeners.add(l)
    return () => this.engineListeners.delete(l)
  }

  private setEngine(state: EngineState): void {
    if (this.engine === state) return
    this.engine = state
    for (const l of this.engineListeners) l(state)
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
    this.engine = "unknown"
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
