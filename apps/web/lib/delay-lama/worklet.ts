/*
 * The AudioWorklet that runs the MonkSynth port. scripts/build-delay-lama-worklet.ts bundles it
 * to public/delay-lama/monksynth-worklet.js before dev and build.
 *
 * Messages in: param, noteOn, noteOff (each at an absolute frame, or the next block when none
 * is given), events (a list to schedule), backing (the kick's and bass's), reverb (its settings,
 * from the next block), clear (drop what is scheduled), allOff, state, hello (answered with this
 * bundle's PROTOCOL_VERSION, so the page can tell a stale cached worklet).
 * Messages out: hello, out, the output changes of a block (note held, the vowel echo, a routed wheel's
 * pitch bend), with the vowel echo sent at most every 1/60 s.
 *
 * processorOptions.params, .events, .backing and .reverb set the state and schedule a whole song
 * at once, which an OfflineAudioContext needs: it starts rendering before any message arrives.
 * The chain (chain.ts) runs the monk, his reverb and then the backing in each block, so all keep
 * the same frames.
 */

import { LamaChain } from "./chain"
import { P } from "./params"
import type { OutputChange } from "./processor"
import {
  PROTOCOL_VERSION,
  WORKLET_NAME,
  type WorkletMessage,
  type WorkletOptions,
  type WorkletReply,
} from "./protocol"

declare const sampleRate: number
declare const currentFrame: number
declare function registerProcessor(name: string, ctor: unknown): void
declare class AudioWorkletProcessor {
  readonly port: MessagePort
  constructor(options?: unknown)
}

class MonkSynthWorklet extends AudioWorkletProcessor {
  private chain: LamaChain
  private pendingVowel: number | null = null
  private lastVowelPost = -Infinity

  constructor(options?: { processorOptions?: WorkletOptions }) {
    super(options)
    const opts = options?.processorOptions ?? {}
    this.chain = new LamaChain(sampleRate, opts.params, opts.reverb)
    this.chain.schedule(opts.events ?? [], opts.backing ?? [])
    this.port.onmessage = (e: MessageEvent<WorkletMessage>) => this.onMessage(e.data)
  }

  private onMessage(m: WorkletMessage): void {
    const now = currentFrame
    switch (m.type) {
      case "param":
        this.chain.monk.schedule({ kind: "param", frame: m.frame ?? now, id: m.id, value: m.value })
        break
      case "noteOn":
        this.chain.monk.schedule({
          kind: "noteOn",
          frame: m.frame ?? now,
          note: m.note,
          velocity: m.velocity ?? 1,
        })
        break
      case "noteOff":
        this.chain.monk.schedule({ kind: "noteOff", frame: m.frame ?? now, note: m.note })
        break
      case "events":
        for (const ev of m.events) this.chain.monk.schedule(ev)
        break
      case "backing":
        this.chain.schedule([], m.events)
        break
      case "reverb":
        this.chain.reverb.set(m.settings)
        break
      case "clear":
        this.chain.clearScheduled()
        break
      case "allOff":
        this.chain.allOff()
        break
      case "state":
        this.chain.monk.setState(m.values)
        break
      case "hello":
        this.port.postMessage({ type: "hello", version: PROTOCOL_VERSION } satisfies WorkletReply)
        break
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0]
    const l = out?.[0]
    if (!l) return true
    const r = out[1] ?? l
    const changes = this.chain.process(l, r, l.length, currentFrame)

    let send: OutputChange[] | null = null
    for (const c of changes) {
      if (c.id === P.Vowel && !this.chain.monk.xyNoteActive && !this.chain.monk.vowelFromXY) {
        // a routed wheel's vowel: send at once, as the controller would see it
        send ??= []
        send.push({ id: c.id, value: c.value })
      } else if (c.id === P.Vowel) {
        this.pendingVowel = c.value
      } else {
        send ??= []
        send.push({ id: c.id, value: c.value })
      }
    }
    const t = currentFrame / sampleRate
    if (this.pendingVowel !== null && t - this.lastVowelPost >= 1 / 60) {
      send ??= []
      send.push({ id: P.Vowel, value: this.pendingVowel })
      this.pendingVowel = null
      this.lastVowelPost = t
    }
    if (send) this.port.postMessage({ type: "out", frame: currentFrame, changes: send })
    return true
  }
}

registerProcessor(WORKLET_NAME, MonkSynthWorklet)
