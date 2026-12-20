import type { ParamValues } from "../dsp/params"
import { PARAMS } from "../dsp/params"
import type { MonkEvent, MonkState, TimedEvent } from "../dsp/shell"

export const WORKLET_URL = "/delay-lama/monk-worklet.js"

type Ctx = AudioContext | OfflineAudioContext

async function makeNode(ctx: Ctx, events: TimedEvent[] = []): Promise<AudioWorkletNode> {
  await ctx.audioWorklet.addModule(WORKLET_URL)
  return new AudioWorkletNode(ctx, "monk-synth", {
    numberOfInputs: 0,
    outputChannelCount: [2],
    processorOptions: { events },
  })
}

/** The synth running in an AudioWorklet. Create it from a user gesture (a click or key). */
export class MonkAudio {
  private constructor(
    readonly ctx: AudioContext,
    private node: AudioWorkletNode
  ) {}

  static async create(params: ParamValues, onState: (s: MonkState) => void): Promise<MonkAudio> {
    const ctx = new AudioContext({ latencyHint: "interactive" })
    // resume inside the gesture, before awaiting anything slow
    const resumed = ctx.resume()
    try {
      const node = await makeNode(ctx)
      await resumed
      node.port.onmessage = (m: MessageEvent<MonkState>) => onState(m.data)
      node.connect(ctx.destination)
      const audio = new MonkAudio(ctx, node)
      audio.send(PARAMS.map((p) => ({ type: "param", id: p.id, value: params[p.id] })))
      return audio
    } catch (err) {
      await ctx.close()
      throw err
    }
  }

  get sampleRate(): number {
    return this.ctx.sampleRate
  }

  /** Apply now (the next audio block). */
  send(events: MonkEvent[]) {
    this.node.port.postMessage({
      type: "events",
      events: events.map((event) => ({ frame: 0, event })),
    })
  }

  /** Apply at context times in seconds, sample-accurately. */
  sendAt(events: { time: number; event: MonkEvent }[]) {
    const sr = this.ctx.sampleRate
    this.node.port.postMessage({
      type: "events",
      events: events.map(({ time, event }) => ({ frame: Math.round(time * sr), event })),
    })
  }

  /** Forget everything scheduled that has not yet happened. */
  clear() {
    this.node.port.postMessage({ type: "clear" })
  }

  async close() {
    this.node.port.postMessage({ type: "stop" })
    this.node.disconnect()
    await this.ctx.close()
  }
}

/** Renders timed events offline through the same worklet, to an audio buffer. */
export async function renderOffline(
  params: ParamValues,
  events: { time: number; event: MonkEvent }[],
  seconds: number,
  sampleRate = 44100
): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate)
  const timed: TimedEvent[] = [
    ...PARAMS.map((p) => ({
      frame: 0,
      event: { type: "param", id: p.id, value: params[p.id] } as MonkEvent,
    })),
    ...events.map(({ time, event }) => ({ frame: Math.round(time * sampleRate), event })),
  ]
  const node = await makeNode(ctx, timed)
  node.connect(ctx.destination)
  return ctx.startRendering()
}
