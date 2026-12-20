/*
 * Port of the plugin shell of MonkSynth (cpp/src/processor.cpp, MIT, Copyright (c) 2026
 * Jonathan Taylor; see ../../LICENSE): normalised parameters onto the engine, the XY pad and
 * MIDI note bookkeeping, and the pitch-wheel routing. Events carry a frame number and are applied
 * at that frame, as the plugin applies its timestamped parameter points and note events.
 */
import { MonkSynthEngine } from "./engine"
import {
  CC_TO_PARAM,
  defaultParams,
  type ParamId,
  type ParamValues,
  type PitchBendMode,
  unisonCount,
  xyPitchToHz,
} from "./params"

export type MonkEvent =
  | { type: "noteOn"; note: number; velocity?: number }
  | { type: "noteOff"; note: number }
  | { type: "param"; id: ParamId; value: number }
  /** A MIDI CC by number, value 0-127. */
  | { type: "cc"; cc: number; value: number }
  /** The hardware pitch wheel, 0-1 with 0.5 at rest. */
  | { type: "wheel"; value: number }
  | { type: "wheelMode"; mode: PitchBendMode }
  | { type: "xyOn"; pitch: number; vowel: number }
  | { type: "xyMove"; pitch: number; vowel: number }
  | { type: "xyOff" }
  | { type: "allOff" }

export type TimedEvent = { frame: number; event: MonkEvent }

export type MonkState = {
  noteActive: boolean
  vowel: number
  pitch: number
  level: number
}

export class MonkShell {
  readonly engine: MonkSynthEngine
  params: ParamValues = defaultParams()
  private pending: TimedEvent[] = []
  private frame = 0
  private midiNoteCount = 0
  private xyNoteActive = false
  private xyPendingPitch = 0.5
  private mode: PitchBendMode = "classic"
  /** Smoothed vowel written back by the XY pad, so the face and fader follow it. */
  vowelFromXY = false
  lastPeak = 0

  constructor(sampleRate: number) {
    this.engine = new MonkSynthEngine(sampleRate)
    this.applyAll()
  }

  get currentFrame(): number {
    return this.frame
  }

  applyAll() {
    for (const id of Object.keys(this.params) as ParamId[]) this.applyParam(id, this.params[id])
    this.vowelFromXY = false
  }

  schedule(events: TimedEvent[]) {
    for (const e of events) this.pending.push(e)
    // stable sort by frame; array order breaks ties (parameters were pushed before notes)
    this.pending = this.pending
      .map((e, i) => ({ e, i }))
      .sort((a, b) => a.e.frame - b.e.frame || a.i - b.i)
      .map((x) => x.e)
  }

  /** Drop every event not yet applied (the sequencer stopping or being rescheduled). */
  clearPending() {
    this.pending = []
  }

  noteActive(): boolean {
    return this.midiNoteCount > 0 || this.xyNoteActive
  }

  state(): MonkState {
    return {
      noteActive: this.noteActive(),
      vowel: this.engine.getVowel(),
      pitch: this.engine.getPitchNormalized(),
      level: this.lastPeak,
    }
  }

  applyParam(id: ParamId, value: number) {
    const e = this.engine
    this.params[id] = value
    switch (id) {
      case "portTime":
        e.setGlide(value)
        break
      case "vowel":
        e.setVowel(value)
        this.vowelFromXY = false
        break
      case "delay":
        e.setDelayMix(value)
        break
      case "headSize":
        e.setVoice(value)
        break
      case "vibrato":
        e.setVibrato(value)
        break
      case "vibratoRate":
        e.setVibratoRate(value)
        break
      case "aspiration":
        e.setAspiration(value)
        break
      case "attack":
        e.setAttack(value * 5)
        break
      case "decay":
        e.setDecay(value * 5)
        break
      case "sustain":
        e.setSustain(value)
        break
      case "release":
        e.setRelease(value * 5)
        break
      case "unison":
        e.setUnison(unisonCount(value))
        break
      case "unisonDetune":
        e.setUnisonDetune(value * 50)
        break
      case "delayRate":
        e.setDelayRate(value)
        break
      case "level":
        e.setLevel(value)
        break
      case "voiceSpread":
        e.setUnisonVoiceSpread(value * 0.5)
        break
      case "pitchBend":
        e.setPitchBend((value - 0.5) * 24)
        break
    }
  }

  private apply(ev: MonkEvent) {
    const e = this.engine
    switch (ev.type) {
      case "param":
        this.applyParam(ev.id, ev.value)
        break
      case "cc": {
        const id = CC_TO_PARAM[ev.cc]
        if (id) this.applyParam(id, Math.min(1, Math.max(0, ev.value / 127)))
        break
      }
      case "wheelMode":
        this.mode = ev.mode
        break
      case "wheel": {
        const v = Math.min(1, Math.max(0, ev.value))
        if (this.mode === "classic") {
          this.applyParam("vowel", v)
        } else if (this.mode === "pitch") {
          this.applyParam("pitchBend", v)
        } else {
          this.applyParam("pitchBend", v)
          // The XY pad's smoothed vowel would fight this write while it is tracking.
          if (!this.xyNoteActive) {
            this.applyParam("vowel", this.mode === "bothInverted" ? 1 - v : v)
          }
        }
        break
      }
      case "noteOn":
        e.noteOn(ev.note, ev.velocity ?? 1)
        this.midiNoteCount++
        break
      case "noteOff":
        if (this.midiNoteCount > 0) this.midiNoteCount--
        e.noteOff(ev.note)
        if (this.xyNoteActive && this.midiNoteCount === 0) {
          // The pad is still held: keep its pitch in control.
          e.setPitchHz(xyPitchToHz(this.xyPendingPitch))
        }
        break
      case "xyOn":
        this.xyPendingPitch = ev.pitch
        this.xyNoteActive = true
        e.setPitchHz(xyPitchToHz(ev.pitch))
        e.setVowel(ev.vowel)
        this.vowelFromXY = true
        break
      case "xyMove":
        this.xyPendingPitch = ev.pitch
        if (this.xyNoteActive) e.setPitchHz(xyPitchToHz(ev.pitch))
        e.setVowel(ev.vowel)
        this.vowelFromXY = true
        break
      case "xyOff":
        this.xyNoteActive = false
        if (this.midiNoteCount > 0) e.restoreNoteStack()
        else e.noteOff(60)
        break
      case "allOff":
        this.midiNoteCount = 0
        this.xyNoteActive = false
        while (e.held.length > 0) e.noteOff(e.held[e.held.length - 1].note)
        e.noteOff(60)
        break
    }
  }

  /** Render a block, applying every due event at its own frame. */
  process(outL: Float32Array, outR: Float32Array, n: number) {
    let rendered = 0
    const end = this.frame + n
    while (this.pending.length > 0 && this.pending[0].frame < end) {
      const item = this.pending.shift() as TimedEvent
      const upTo = Math.max(rendered, Math.min(n, item.frame - this.frame))
      if (upTo > rendered) {
        this.engine.process(outL, outR, upTo - rendered, rendered)
        rendered = upTo
      }
      this.apply(item.event)
    }
    if (rendered < n) this.engine.process(outL, outR, n - rendered, rendered)
    this.frame = end

    let peak = 0
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(outL[i]), Math.abs(outR[i]))
    this.lastPeak = peak
  }
}
