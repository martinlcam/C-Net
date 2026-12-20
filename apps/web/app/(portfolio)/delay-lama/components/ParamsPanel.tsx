"use client"

import { useMonk } from "../lib/audio/MonkContext"
import { PARAMS, type ParamId } from "../lib/dsp/params"

/** The plugin's parameters the panel has no knob for, as in a host's generic editor. */
const SHOWN: ParamId[] = [
  "vibrato",
  "vibratoRate",
  "aspiration",
  "attack",
  "decay",
  "sustain",
  "release",
  "unison",
  "unisonDetune",
  "voiceSpread",
  "delayRate",
  "level",
]

const HINT: Partial<Record<ParamId, string>> = {
  vibrato: "CC1",
  portTime: "CC5",
  level: "CC7",
  delay: "CC12",
  headSize: "CC13",
}

export function ParamsPanel() {
  const monk = useMonk()
  return (
    <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {PARAMS.filter((p) => SHOWN.includes(p.id)).map((p) => (
        <label key={p.id} className="block">
          <span className="flex items-baseline justify-between text-sm">
            <span className="font-medium text-gc-ink">
              {p.name}
              {HINT[p.id] && (
                <span className="ml-2 font-mono text-[10px] text-gc-muted">{HINT[p.id]}</span>
              )}
            </span>
            <span className="font-mono text-xs text-gc-ink-soft tabular-nums">
              {p.display(monk.params[p.id])} {p.unit}
            </span>
          </span>
          <input
            type="range"
            min={0}
            max={p.id === "unison" ? 9 : 1000}
            step={1}
            value={
              p.id === "unison"
                ? Math.round(monk.params.unison * 9)
                : Math.round(monk.params[p.id] * 1000)
            }
            onChange={(e) => {
              const raw = Number(e.target.value)
              monk.setParam(p.id, p.id === "unison" ? raw / 9 : raw / 1000)
            }}
            onDoubleClick={() => monk.setParam(p.id, p.default)}
            className="mt-1 h-6 w-full cursor-pointer accent-gc-ink"
          />
        </label>
      ))}
    </div>
  )
}
