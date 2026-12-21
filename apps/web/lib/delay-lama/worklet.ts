/*
 * The AudioWorklet that runs the MonkSynth port. scripts/build-delay-lama-worklet.ts bundles it
 * to public/delay-lama/monksynth-worklet.js before dev and build.
 *
 * Messages in: param, noteOn, noteOff (each at an absolute frame, or the next block when none
 * is given), events (a list to schedule), backing (the kick's and bass's), clear (drop what is
 * scheduled), allOff, state.
 * Messages out: out, the output changes of a block (note held, the vowel echo, a routed wheel's
 * pitch bend), with the vowel echo sent at most every 1/60 s.
 *
 * processorOptions.params, .events and .backing set the state and schedule a whole song at
 * once, which an OfflineAudioContext needs: it starts rendering before any message arrives.
 * The backing (backing.ts) is added after the monk in each block, so both keep the same frames.
 */

import { BackingSynth } from "./backing"
import { P } from "./params"
import { MonkProcessor, type OutputChange } from "./processor"
import { WORKLET_NAME, type WorkletMessage, type WorkletOptions } from "./protocol"

declare const sampleRate: number
declare const currentFrame: number
declare function registerProcessor(name: string, ctor: unknown): void
declare class AudioWorkletProcessor {
  readonly port: MessagePort
  constructor(options?: unknown)
}

class MonkSynthWorklet extends AudioWorkletProcessor {
  private proc: MonkProcessor
  private backing: BackingSynth
  private pendingVowel: number | null = null
  private lastVowelPost = -Infinity

  constructor(options?: { processorOptions?: WorkletOptions }) {
    super(options)
    const opts = options?.processorOptions ?? {}
    this.proc = new MonkProcessor(sampleRate, opts.params)
    for (const ev of opts.events ?? []) this.proc.schedule(ev)
    this.backing = new BackingSynth(sampleRate)
    for (const ev of opts.backing ?? []) this.backing.schedule(ev)
    this.port.onmessage = (e: MessageEvent<WorkletMessage>) => this.onMessage(e.data)
  }

  private onMessage(m: WorkletMessage): void {
    const now = currentFrame
    switch (m.type) {
      case "param":
        this.proc.schedule({ kind: "param", frame: m.frame ?? now, id: m.id, value: m.value })
        break
      case "noteOn":
        this.proc.schedule({
          kind: "noteOn",
          frame: m.frame ?? now,
          note: m.note,
          velocity: m.velocity ?? 1,
        })
        break
      case "noteOff":
        this.proc.schedule({ kind: "noteOff", frame: m.frame ?? now, note: m.note })
        break
      case "events":
        for (const ev of m.events) this.proc.schedule(ev)
        break
      case "backing":
        for (const ev of m.events) this.backing.schedule(ev)
        break
      case "clear":
        this.proc.clearScheduled()
        this.backing.clearScheduled()
        break
      case "allOff":
        this.proc.allNotesOff()
        this.backing.allOff()
        break
      case "state":
        this.proc.setState(m.values)
        break
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0]
    const l = out?.[0]
    if (!l) return true
    const r = out[1] ?? l
    const changes = this.proc.process(l, r, l.length, currentFrame)
    this.backing.process(l, r, l.length, currentFrame)

    let send: OutputChange[] | null = null
    for (const c of changes) {
      if (c.id === P.Vowel && !this.proc.xyNoteActive && !this.proc.vowelFromXY) {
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
