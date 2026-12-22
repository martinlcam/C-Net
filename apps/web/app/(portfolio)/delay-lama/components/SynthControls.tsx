"use client"

import { useState } from "react"
import {
  P,
  PARAM_INFO,
  PitchBendMode,
  PRESETS,
  pitchBendModeFromNormalized,
  pitchBendModeToNormalized,
} from "@/lib/delay-lama/params"
import type { DelayLama } from "../lib/use-delay-lama"
import { useScrollSafeRange } from "../lib/use-scroll-safe-range"
import { Note } from "./Note"

/* on a touch screen: 44px to hit, and no wait for a double-tap zoom */
export const button =
  "inline-flex h-9 touch-manipulation pointer-coarse:h-11 items-center justify-center gap-1.5 rounded-lg px-3.5 text-sm font-medium outline-none transition-[background-color,border-color,box-shadow,color] duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)] disabled:opacity-50"
export const buttonDark = `${button} bg-gc-ink text-gc-paper hover:bg-gc-ink-soft`
export const buttonLine = `${button} border border-gc-surface-hover text-gc-ink hover:border-gc-ink`
/* 16px text on a touch screen, or iOS zooms the page into a field when it is focused */
export const field =
  "h-9 pointer-coarse:h-11 pointer-coarse:text-base rounded-lg border border-gc-surface-hover bg-gc-paper px-2.5 text-sm text-gc-ink outline-none transition-[border-color,box-shadow] duration-150 ease-snap hover:border-gc-ink focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]"
/* names a control: plain sentence case, read as a label rather than set as a heading */
export const label = "text-gc-ink-soft text-xs font-medium"

/* the parameters the classic face has no control for, which MonkSynth's host shows instead */
const ADVANCED = [
  [P.Vibrato, P.VibratoRate, P.Aspiration, P.Level, P.DelayRate],
  [P.Attack, P.Decay, P.Sustain, P.Release],
  [P.Unison, P.UnisonDetune, P.UnisonVoiceSpread],
] as const
const GROUPS = ["Voice", "Envelope", "Unison"]

const ROUTINGS = [
  { mode: PitchBendMode.Classic, name: "Classic: wheel moves the vowel" },
  { mode: PitchBendMode.Both, name: "Both: wheel bends and moves the vowel" },
  { mode: PitchBendMode.BothInverted, name: "Both, vowel inverted" },
  { mode: PitchBendMode.Pitch, name: "Pitch: wheel bends only" },
]

export function SynthControls({ lama }: Readonly<{ lama: DelayLama }>) {
  const [preset, setPreset] = useState("Rabten")
  const midiNote: Record<typeof lama.midi, string> = {
    off: "",
    connecting: "Asking for MIDI…",
    on: lama.midiInputs.length > 0 ? lama.midiInputs.join(", ") : "No MIDI inputs yet",
    unsupported: "This browser has no Web MIDI",
    denied: "MIDI access was refused",
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-3">
        <button
          type="button"
          className={lama.audioOn ? buttonLine : buttonDark}
          onClick={() => void lama.start()}
          data-testid="lama-start"
        >
          {lama.audioOn ? "Audio on" : "Start audio"}
        </button>
        <label className="flex flex-col gap-1.5">
          <span className={label}>Preset</span>
          <select
            className={field}
            value={preset}
            data-testid="lama-preset"
            onChange={(e) => {
              const p = PRESETS.find((x) => x.name === e.target.value)
              if (!p) return
              setPreset(p.name)
              lama.loadPreset(p)
            }}
          >
            {PRESETS.map((p) => (
              <option key={p.name}>{p.name}</option>
            ))}
          </select>
        </label>
        <button type="button" className={buttonLine} onClick={() => void lama.connectMidi()}>
          {lama.midi === "on" ? "MIDI connected" : "Connect MIDI"}
        </button>
        {midiNote[lama.midi] && (
          <p className="basis-full font-mono text-gc-muted text-xs">{midiNote[lama.midi]}</p>
        )}
      </div>

      <Note plain>
        One control was never on his panel: on a MIDI keyboard, the mod wheel adds vibrato. Here it
        also has a slider, Vibrato, under Voice.
      </Note>

      <label className="flex flex-col gap-1.5">
        <span className={label}>Pitch wheel</span>
        <select
          className={field}
          value={pitchBendModeFromNormalized(lama.params[P.PitchBendRouting])}
          onChange={(e) =>
            lama.setParam(
              P.PitchBendRouting,
              pitchBendModeToNormalized(Number(e.target.value) as PitchBendMode)
            )
          }
        >
          {ROUTINGS.map((r) => (
            <option key={r.mode} value={r.mode}>
              {r.name}
            </option>
          ))}
        </select>
      </label>

      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
        {ADVANCED.map((ids, g) => (
          <fieldset key={GROUPS[g]} className="flex flex-col gap-3">
            <legend className={`${label} mb-3`}>{GROUPS[g]}</legend>
            {ids.map((id) => (
              <ParamRange key={id} id={id} lama={lama} />
            ))}
            {g === 0 && <ReverbRange lama={lama} />}
          </fieldset>
        ))}
      </div>
    </div>
  )
}

function ParamRange({ id, lama }: Readonly<{ id: number; lama: DelayLama }>) {
  const info = PARAM_INFO[id]
  const value = lama.params[id]
  const range = useScrollSafeRange((v) => lama.setParam(id, v))
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between text-gc-ink-soft text-xs">
        {info.name}
        <span className="font-mono text-[11px] text-gc-muted">{info.display(value)}</span>
      </span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.001}
        value={value}
        {...range}
        className="h-4 w-full cursor-pointer touch-pan-y accent-gc-ink"
      />
    </label>
  )
}

/*
 * The reverb after the monk, which MonkSynth does not have: how much of it is heard. Off by
 * default, so he sounds as the plugin does; a song can bring its own, decay and tone with it.
 */
function ReverbRange({ lama }: Readonly<{ lama: DelayLama }>) {
  const { amount, decay } = lama.reverb
  const range = useScrollSafeRange((v) => lama.setReverb({ amount: v }))
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between text-gc-ink-soft text-xs">
        Reverb
        <span className="font-mono text-[11px] text-gc-muted">
          {amount > 0 ? `${Math.round(amount * 100)}%, ${decay.toFixed(1)} s` : "off"}
        </span>
      </span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={amount}
        data-testid="lama-reverb"
        {...range}
        className="h-4 w-full cursor-pointer touch-pan-y accent-gc-ink"
      />
    </label>
  )
}
