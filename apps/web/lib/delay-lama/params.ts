/*
 * MonkSynth's parameters as its VST3 controller declares them (cpp/src/plugin_cids.h and
 * controller.cpp), with the presets shipped in its presets/ folder. Values are normalised 0-1,
 * as the plugin keeps them; the display ranges are the controller's.
 */

export const P = {
  PortTime: 0,
  Vowel: 1,
  Delay: 2,
  HeadSize: 3,
  Vibrato: 4,
  VibratoRate: 5,
  Aspiration: 6,
  Attack: 7,
  Decay: 8,
  Sustain: 9,
  Release: 10,
  Unison: 11,
  UnisonDetune: 12,
  DelayRate: 13,
  Level: 14,
  UnisonVoiceSpread: 15,
  /** 1 note on, 0 note off */
  XYNoteOn: 16,
  /** the pad's Y: target vowel */
  XYVowel: 17,
  /** the pad's X: target pitch, C3 to C4 */
  XYPitchTarget: 18,
  /** ±12 semitones, 0.5 is none */
  PitchBend: 19,
  /** Classic / Both / Both inverted / Pitch */
  PitchBendRouting: 20,
  /** the hardware wheel, in the Both modes */
  PitchWheelRaw: 21,
} as const

export type ParamId = (typeof P)[keyof typeof P]

export const NUM_PARAMS = 22

/** Processor::paramValues_'s initial values */
export const DEFAULT_PARAMS: readonly number[] = [
  0.5, 0.5, 0.8, 0.5, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0, 0.5, 1, 0, 0, 0.5, 0.5, 0.5, 0, 0.5,
]

export const PitchBendMode = { Classic: 0, Both: 1, BothInverted: 2, Pitch: 3 } as const
export type PitchBendMode = (typeof PitchBendMode)[keyof typeof PitchBendMode]

export function pitchBendModeFromNormalized(v: number): PitchBendMode {
  let i = Math.trunc(v * 3 + 0.5)
  if (i < 0) i = 0
  if (i > 3) i = 3
  return i as PitchBendMode
}

export function pitchBendModeToNormalized(m: PitchBendMode): number {
  return m / 3
}

/** The unison voice count a normalised value stands for, as the processor rounds it. */
export function unisonCount(v: number): number {
  return Math.trunc(v * 9 + 1.5)
}

type ParamInfo = {
  id: ParamId
  name: string
  /** the value the host shows, from the normalised one */
  display: (v: number) => string
}

const fixed =
  (digits: number, unit = "") =>
  (v: number) =>
    `${v.toFixed(digits)}${unit ? ` ${unit}` : ""}`

/** Names and units as MonkSynth's controller registers them. */
export const PARAM_INFO: Record<number, ParamInfo> = {
  [P.PortTime]: {
    id: P.PortTime,
    name: "PortTime",
    display: (v) => `${Math.round(v * 1000)} Hours`,
  },
  [P.Vowel]: { id: P.Vowel, name: "Vowel", display: fixed(3) },
  [P.Delay]: { id: P.Delay, name: "Delay", display: (v) => `${v.toFixed(3)} dB` },
  [P.HeadSize]: { id: P.HeadSize, name: "HeadSize", display: (v) => `${Math.round(v * 30)} cm` },
  [P.Vibrato]: { id: P.Vibrato, name: "Vibrato", display: fixed(3) },
  [P.VibratoRate]: { id: P.VibratoRate, name: "Vib Rate", display: fixed(3) },
  [P.Aspiration]: { id: P.Aspiration, name: "Breath", display: fixed(3) },
  [P.Attack]: { id: P.Attack, name: "Attack", display: (v) => `${(v * 5).toFixed(2)} s` },
  [P.Decay]: { id: P.Decay, name: "Decay", display: (v) => `${(v * 5).toFixed(2)} s` },
  [P.Sustain]: { id: P.Sustain, name: "Sustain", display: fixed(2) },
  [P.Release]: { id: P.Release, name: "Release", display: (v) => `${(v * 5).toFixed(2)} s` },
  [P.Unison]: { id: P.Unison, name: "Unison", display: (v) => `${unisonCount(v)}` },
  [P.UnisonDetune]: {
    id: P.UnisonDetune,
    name: "Detune",
    display: (v) => `${Math.round(v * 50)} ct`,
  },
  [P.DelayRate]: { id: P.DelayRate, name: "Delay Rate", display: fixed(3) },
  [P.Level]: { id: P.Level, name: "Level", display: fixed(3) },
  [P.UnisonVoiceSpread]: { id: P.UnisonVoiceSpread, name: "Voice Spread", display: fixed(3) },
  [P.PitchBend]: {
    id: P.PitchBend,
    name: "Pitch Bend",
    display: (v) => `${((v - 0.5) * 24).toFixed(1)} st`,
  },
}

export type Preset = { name: string; values: readonly number[] }

/*
 * MonkSynth's factory presets, read from presets/*.vstpreset: each stores the first 19
 * parameters (PortTime to XY Pitch) as little-endian floats. Rabten is the plugin's default.
 */
export const PRESETS: readonly Preset[] = [
  {
    name: "Rabten",
    values: [0.5, 0.5, 0.8, 0.5, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0, 0.5, 1, 0, 0, 0.5, 0.5],
  },
  {
    name: "Dorje",
    values: [0.4, 0.5, 0.3, 0, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0, 0.5, 1, 0, 0, 0.5, 0.5],
  },
  {
    name: "Jamyang",
    values: [0.5, 0.5, 0, 0.75, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0, 0.5, 1, 0, 0, 0.5, 0.5],
  },
  {
    name: "Monastary",
    values: [
      0.4, 0.4452, 0.3, 0, 0.0945, 0.5, 0.0342, 0.1096, 0, 1, 0.0411, 0.2648, 0.4658, 0.3356, 1,
      0.1781, 0, 0.5, 0.5,
    ],
  },
  {
    name: "Ngawang",
    values: [0.8, 0.5, 0.6, 0.25, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0, 0.5, 1, 0, 0, 0.5, 0.5],
  },
  {
    name: "Tinley",
    values: [1, 0.5, 0.9, 1, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0, 0.5, 1, 0, 0, 0.5, 0.5],
  },
]

/*
 * A stored state over the current parameters: as Processor::setState reads it, a short state
 * stops early and leaves the rest as they were. Non-finite values are skipped, as the
 * controller does.
 */
export function applyState(current: readonly number[], state: readonly number[]): number[] {
  const next = current.slice(0, NUM_PARAMS)
  for (let i = 0; i < NUM_PARAMS && i < state.length; i++) {
    if (Number.isFinite(state[i])) next[i] = state[i]
  }
  return next
}

/** The XY pad's pitch: C3 (130.81 Hz) to C4 across its width. */
export function xyPitchHz(x: number): number {
  return 130.81 * 2 ** x
}
