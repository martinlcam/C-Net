/*
 * The plugin layer: a TypeScript port of MonkSynth's cpp/src/processor.cpp
 * (https://github.com/JonET/monksynth, MIT, Copyright (c) 2026 Jonathan Taylor; see
 * monksynth/LICENSE).
 *
 * It owns the engine, keeps the 22 normalised parameters, counts held MIDI notes, runs the XY
 * pad and the pitch-wheel routing, and renders each block up to every timestamped event before
 * applying it. What the VST3 processor sends back to its controller (note held, the vowel the
 * engine glides to, the pitch bend a routed wheel sets) comes back as output changes.
 */

import { MonkSynthEngine } from "./monksynth/synth"
import {
  applyState,
  DEFAULT_PARAMS,
  NUM_PARAMS,
  P,
  PitchBendMode,
  pitchBendModeFromNormalized,
  unisonCount,
  xyPitchHz,
} from "./params"

/** the output parameter the monk's face follows: 1 while a note is held */
export const NOTE_ACTIVE = 200

export type TimelineEvent =
  | { kind: "param"; frame: number; id: number; value: number }
  | { kind: "noteOn"; frame: number; note: number; velocity: number }
  | { kind: "noteOff"; frame: number; note: number }

export type OutputChange = { id: number; value: number }

type Pending = TimelineEvent & { seq: number }

/** f32 rounding, as the plugin keeps its values in floats */
const f32 = Math.fround

export class MonkProcessor {
  readonly engine: MonkSynthEngine
  readonly params: number[] = DEFAULT_PARAMS.slice()
  xyNoteActive = false
  xyPendingPitch = 0.5
  midiNoteCount = 0
  lastNoteActive = false
  vowelFromXY = false
  lastSentVowel = 0.5

  private pending: Pending[] = []
  private seq = 0
  private outputs: OutputChange[] = []

  constructor(sampleRate: number, state?: readonly number[]) {
    this.engine = new MonkSynthEngine(sampleRate)
    if (state) this.params.splice(0, NUM_PARAMS, ...applyState(this.params, state))
    this.applyParametersToDsp()
  }

  /** Processor::applyParametersToDsp, run on activation and after a state load. */
  applyParametersToDsp(): void {
    const e = this.engine
    const p = this.params
    e.setGlide(p[P.PortTime])
    e.setVowel(p[P.Vowel])
    e.setDelayMix(p[P.Delay])
    e.setVoice(p[P.HeadSize])
    e.setVibrato(p[P.Vibrato])
    e.setVibratoRate(p[P.VibratoRate])
    e.setAspiration(p[P.Aspiration])
    e.setAttack(f32(p[P.Attack] * 5))
    e.setDecay(f32(p[P.Decay] * 5))
    e.setSustain(p[P.Sustain])
    e.setRelease(f32(p[P.Release] * 5))
    e.setUnison(unisonCount(p[P.Unison]))
    e.setUnisonDetune(f32(p[P.UnisonDetune] * 50))
    e.setDelayRate(p[P.DelayRate])
    e.setLevel(p[P.Level])
    e.setUnisonVoiceSpread(f32(p[P.UnisonVoiceSpread] * 0.5))
    e.setPitchBend(f32((p[P.PitchBend] - 0.5) * 24))
    this.vowelFromXY = false
    this.lastSentVowel = p[P.Vowel]
  }

  /** Processor::setState: a short state leaves the rest as it was. */
  setState(state: readonly number[]): void {
    const next = applyState(this.params, state)
    for (let i = 0; i < NUM_PARAMS; i++) this.params[i] = next[i]
    this.applyParametersToDsp()
  }

  private emit(id: number, value: number): void {
    this.outputs.push({ id, value })
  }

  applyParameter(id: number, value: number): void {
    const fval = f32(value)
    const e = this.engine
    if (id >= 0 && id < NUM_PARAMS) this.params[id] = fval

    switch (id) {
      case P.PortTime:
        e.setGlide(fval)
        break
      case P.Vowel:
        e.setVowel(fval)
        this.vowelFromXY = false
        this.lastSentVowel = fval
        break
      case P.Delay:
        e.setDelayMix(fval)
        break
      case P.HeadSize:
        e.setVoice(fval)
        break
      case P.Vibrato:
        e.setVibrato(fval)
        break
      case P.VibratoRate:
        e.setVibratoRate(fval)
        break
      case P.Aspiration:
        e.setAspiration(fval)
        break
      case P.Attack:
        e.setAttack(f32(fval * 5))
        break
      case P.Decay:
        e.setDecay(f32(fval * 5))
        break
      case P.Sustain:
        e.setSustain(fval)
        break
      case P.Release:
        e.setRelease(f32(fval * 5))
        break
      case P.Unison:
        e.setUnison(unisonCount(fval))
        break
      case P.UnisonDetune:
        e.setUnisonDetune(f32(fval * 50))
        break
      case P.DelayRate:
        e.setDelayRate(fval)
        break
      case P.Level:
        e.setLevel(fval)
        break
      case P.UnisonVoiceSpread:
        e.setUnisonVoiceSpread(f32(fval * 0.5))
        break
      case P.XYNoteOn:
        if (fval > 0.5) {
          this.xyNoteActive = true
          e.setPitchHz(f32(xyPitchHz(this.xyPendingPitch)))
        } else {
          this.xyNoteActive = false
          // MIDI keys still held: slide back to the held note
          if (this.midiNoteCount > 0) e.restoreNoteStack()
          else e.noteOff(60)
        }
        break
      case P.XYPitchTarget:
        this.xyPendingPitch = fval
        if (this.xyNoteActive) e.setPitchHz(f32(xyPitchHz(fval)))
        break
      case P.XYVowel:
        e.setVowel(fval)
        this.vowelFromXY = true
        break
      case P.PitchBend:
        e.setPitchBend(f32((fval - 0.5) * 24))
        break
      case P.PitchBendRouting:
        break
      case P.PitchWheelRaw: {
        // only live in the Both modes: the wheel bends and moves the vowel
        const mode = pitchBendModeFromNormalized(this.params[P.PitchBendRouting])
        if (mode !== PitchBendMode.Both && mode !== PitchBendMode.BothInverted) break
        e.setPitchBend(f32((fval - 0.5) * 24))
        this.params[P.PitchBend] = fval
        this.emit(P.PitchBend, fval)
        // the pad's vowel wins while it is held
        if (!this.xyNoteActive) {
          const vowel = mode === PitchBendMode.BothInverted ? f32(1 - fval) : fval
          e.setVowel(vowel)
          this.params[P.Vowel] = vowel
          this.vowelFromXY = false
          this.lastSentVowel = vowel
          this.emit(P.Vowel, vowel)
        }
        break
      }
      default:
        break
    }
  }

  noteOn(note: number, velocity: number): void {
    this.engine.noteOn(note, velocity)
    this.midiNoteCount++
  }

  noteOff(note: number): void {
    if (this.midiNoteCount > 0) this.midiNoteCount--
    if (this.xyNoteActive && this.midiNoteCount === 0) {
      // the pad is held: let go of the key but keep the pad's pitch
      this.engine.noteOff(note)
      this.engine.setPitchHz(f32(xyPitchHz(this.xyPendingPitch)))
    } else {
      this.engine.noteOff(note)
    }
  }

  /*
   * Not in MonkSynth (a host sends note-offs itself): lets go of every key and the pad, for the
   * page's stop button and when the tab loses focus. Each held note gets its own note-off, so the
   * engine releases as it would.
   */
  allNotesOff(): void {
    this.pending = this.pending.filter((p) => p.kind === "param")
    if (this.xyNoteActive) this.applyParameter(P.XYNoteOn, 0)
    for (const h of this.engine.held.slice()) this.noteOff(h.note)
    this.midiNoteCount = 0
    this.engine.noteOff(60)
  }

  applyEvent(ev: TimelineEvent): void {
    if (ev.kind === "param") this.applyParameter(ev.id, ev.value)
    else if (ev.kind === "noteOn") this.noteOn(ev.note, ev.velocity)
    else this.noteOff(ev.note)
  }

  /** Queue an event at an absolute frame; one already past plays at the next block's start. */
  schedule(ev: TimelineEvent): void {
    this.pending.push({ ...ev, seq: this.seq++ })
  }

  /** Drop every queued event that has not played. */
  clearScheduled(): void {
    this.pending = []
  }

  get scheduledCount(): number {
    return this.pending.length
  }

  /*
   * Render n frames starting at absolute frame startFrame. As Processor::process does, the
   * events due in the block are sorted by offset (parameters before notes at equal offsets,
   * else in arrival order) and the block is rendered up to each before it is applied. Returns
   * the output changes, valid until the next call.
   */
  process(outL: Float32Array, outR: Float32Array, n: number, startFrame = 0): OutputChange[] {
    this.outputs.length = 0
    const end = startFrame + n
    let due: Pending[] | null = null
    if (this.pending.length > 0) {
      const later: Pending[] = []
      for (const p of this.pending) {
        if (p.frame < end) {
          if (!due) due = []
          due.push(p)
        } else later.push(p)
      }
      this.pending = later
    }

    let rendered = 0
    const renderTo = (upTo: number) => {
      const to = Math.min(upTo, n)
      if (to > rendered) {
        this.engine.process(outL, outR, to - rendered, rendered)
        rendered = to
      }
    }

    if (due) {
      const offset = (p: Pending) => Math.max(0, Math.floor(p.frame - startFrame))
      const rank = (p: Pending) => (p.kind === "param" ? 0 : 1)
      due.sort((a, b) => offset(a) - offset(b) || rank(a) - rank(b) || a.seq - b.seq)
      for (const p of due) {
        renderTo(offset(p))
        this.applyEvent(p)
      }
    }
    renderTo(n)

    const active = this.midiNoteCount > 0 || this.xyNoteActive
    if (active !== this.lastNoteActive) {
      this.lastNoteActive = active
      this.emit(NOTE_ACTIVE, active ? 1 : 0)
    }

    // the smoothed vowel back to the face and the fader, while the pad or XY Vowel drives it
    if (this.xyNoteActive || this.vowelFromXY) {
      const vowel = this.engine.getVowel()
      if (vowel !== this.lastSentVowel) {
        this.emit(P.Vowel, vowel)
        this.lastSentVowel = vowel
      }
    }
    return this.outputs
  }
}

/*
 * The controller's MIDI mapping (Controller::getMidiControllerAssignment): CC1 vibrato, CC5
 * portamento time, CC7 level, CC12 delay, CC13 head size. Returns the parameter or -1.
 */
export function ccToParam(cc: number): number {
  switch (cc) {
    case 1:
      return P.Vibrato
    case 5:
      return P.PortTime
    case 7:
      return P.Level
    case 12:
      return P.Delay
    case 13:
      return P.HeadSize
    default:
      return -1
  }
}

/** Where the pitch wheel goes in each routing mode, as the controller maps it. */
export function pitchWheelParam(routing: number): number {
  switch (pitchBendModeFromNormalized(routing)) {
    case PitchBendMode.Classic:
      return P.Vowel
    case PitchBendMode.Pitch:
      return P.PitchBend
    default:
      return P.PitchWheelRaw
  }
}

/** A Web MIDI message as the plugin would see it: a timeline event, or null if it is ignored. */
export function midiToEvent(
  data: ArrayLike<number>,
  routing: number,
  frame: number
): TimelineEvent | null {
  if (data.length < 2) return null
  const status = data[0] & 0xf0
  const d1 = data[1] & 0x7f
  const d2 = data.length > 2 ? data[2] & 0x7f : 0
  switch (status) {
    case 0x90:
      if (d2 === 0) return { kind: "noteOff", frame, note: d1 }
      return { kind: "noteOn", frame, note: d1, velocity: d2 / 127 }
    case 0x80:
      return { kind: "noteOff", frame, note: d1 }
    case 0xb0: {
      const id = ccToParam(d1)
      return id < 0 ? null : { kind: "param", frame, id, value: d2 / 127 }
    }
    case 0xe0: {
      const value = ((d2 << 7) | d1) / 16383
      return { kind: "param", frame, id: pitchWheelParam(routing), value }
    }
    default:
      return null
  }
}
