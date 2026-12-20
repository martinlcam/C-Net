/*
 * The plugin's parameters (cpp/src/plugin_cids.h, controller.cpp, processor.h of MonkSynth,
 * MIT, Copyright (c) 2026 Jonathan Taylor; see ../../LICENSE). Every value is normalised 0-1,
 * as in the VST3 plugin; `display` maps it to what the plugin shows.
 */

export type ParamId =
  | "portTime"
  | "vowel"
  | "delay"
  | "headSize"
  | "vibrato"
  | "vibratoRate"
  | "aspiration"
  | "attack"
  | "decay"
  | "sustain"
  | "release"
  | "unison"
  | "unisonDetune"
  | "delayRate"
  | "level"
  | "voiceSpread"
  | "pitchBend"

export type ParamDef = {
  id: ParamId
  /** The plugin's own parameter name. */
  name: string
  default: number
  unit: string
  /** The value shown for a normalised one. */
  display: (n: number) => string
}

const range =
  (min: number, max: number, digits = 1) =>
  (n: number) =>
    (min + n * (max - min)).toFixed(digits)

export const PARAMS: readonly ParamDef[] = [
  { id: "portTime", name: "PortTime", default: 0.5, unit: "Hours", display: range(0, 1000, 0) },
  { id: "vowel", name: "Vowel", default: 0.5, unit: "", display: (n) => n.toFixed(2) },
  { id: "delay", name: "Delay", default: 0.8, unit: "dB", display: (n) => n.toFixed(2) },
  { id: "headSize", name: "HeadSize", default: 0.5, unit: "cm", display: range(0, 30) },
  { id: "vibrato", name: "Vibrato", default: 0, unit: "", display: (n) => n.toFixed(2) },
  { id: "vibratoRate", name: "Vib Rate", default: 0.5, unit: "", display: (n) => n.toFixed(2) },
  { id: "aspiration", name: "Breath", default: 0.5, unit: "", display: (n) => n.toFixed(2) },
  { id: "attack", name: "Attack", default: 0, unit: "s", display: range(0, 5, 2) },
  { id: "decay", name: "Decay", default: 0, unit: "s", display: range(0, 5, 2) },
  { id: "sustain", name: "Sustain", default: 1, unit: "", display: (n) => n.toFixed(2) },
  { id: "release", name: "Release", default: 0, unit: "s", display: range(0, 5, 2) },
  { id: "unison", name: "Unison", default: 0, unit: "", display: (n) => String(unisonCount(n)) },
  { id: "unisonDetune", name: "Detune", default: 0, unit: "ct", display: range(0, 50) },
  { id: "delayRate", name: "Delay Rate", default: 0.5, unit: "", display: (n) => n.toFixed(2) },
  { id: "level", name: "Level", default: 1, unit: "", display: (n) => n.toFixed(2) },
  { id: "voiceSpread", name: "Voice Spread", default: 0, unit: "", display: (n) => n.toFixed(2) },
  { id: "pitchBend", name: "Pitch Bend", default: 0.5, unit: "st", display: range(-12, 12) },
]

export type ParamValues = Record<ParamId, number>

export function defaultParams(): ParamValues {
  return Object.fromEntries(PARAMS.map((p) => [p.id, p.default])) as ParamValues
}

export const unisonCount = (n: number) => Math.trunc(n * 9 + 1.5)

/** How the hardware pitch wheel is routed (the plugin's right-click "Pitch Bend" menu). */
export type PitchBendMode = "classic" | "both" | "bothInverted" | "pitch"
export const PITCH_BEND_MODES: readonly { id: PitchBendMode; label: string }[] = [
  { id: "classic", label: "Vowel (Delay Lama)" },
  { id: "both", label: "Pitch and vowel" },
  { id: "bothInverted", label: "Pitch and inverted vowel" },
  { id: "pitch", label: "Pitch only" },
]

/** MIDI CCs the plugin answers, and the parameter each moves (controller.cpp). */
export const CC_TO_PARAM: Readonly<Record<number, ParamId>> = {
  1: "vibrato",
  5: "portTime",
  7: "level",
  12: "delay",
  13: "headSize",
}

/** The XY pad's pitch range: C3 to C4, `130.81 * 2^x` Hz, as in processor.cpp. */
export const xyPitchToHz = (x: number) => 130.81 * 2 ** x
