"use client"

import { Mic, Power } from "lucide-react"
import { useEffect, useState } from "react"
import { caption, cell, Reveal, Sheet, SheetRails, SheetTitle } from "../../components/Sheet"
import { Keyboard } from "../components/Keyboard"
import { ParamsPanel } from "../components/ParamsPanel"
import { Stage } from "../components/Stage"
import { buttonPrimary, buttonQuiet, buttonQuietOn, field } from "../components/ui"
import { useMonk } from "../lib/audio/MonkContext"
import { PITCH_BEND_MODES, type PitchBendMode } from "../lib/dsp/params"
import { noteName } from "../lib/keys"
import { loadTheme, loadThemeIndex, safeUrl, type Theme } from "../lib/theme"

/** Starts audio (it needs a click), then shows the panel, the other parameters and the keys. */
export function DelayLamaSynthSection() {
  const monk = useMonk()
  const [themeIds, setThemeIds] = useState<string[]>([])
  const [themeId, setThemeId] = useState<string | null>(null)
  const [theme, setTheme] = useState<Theme | null>(null)

  useEffect(() => {
    let cancelled = false
    loadThemeIndex().then(({ ids, initial }) => {
      if (cancelled) return
      setThemeIds(ids)
      setThemeId(initial)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!themeId) return
    let cancelled = false
    loadTheme(themeId).then((t) => {
      if (!cancelled) setTheme(t)
    })
    return () => {
      cancelled = true
    }
  }, [themeId])

  const on = monk.status === "on"
  const url = safeUrl(theme?.info.url)

  return (
    <Sheet id="play" label="The synth" rows="lg:grid-rows-[96px_auto_auto]">
      <SheetRails span="lg:row-span-3" art="signal" />
      <SheetTitle id="play" title="The synth" index="01" />

      <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-2 lg:row-start-2`}>
        <Reveal>
          <Stage theme={theme} />
          <div className="mx-auto mt-4 flex max-w-[420px] flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-gc-ink-soft">
              Theme
              <select
                value={themeId ?? ""}
                onChange={(e) => setThemeId(e.target.value)}
                className={field}
                disabled={themeIds.length < 2}
              >
                {themeIds.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </label>
            {theme && (
              <p className="text-xs text-gc-muted">
                {theme.info.name}
                {theme.info.author ? ` by ${theme.info.author}` : ""}
                {url && (
                  <>
                    {" "}
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-4"
                    >
                      link
                    </a>
                  </>
                )}
              </p>
            )}
          </div>
        </Reveal>
      </div>

      <div className={`${cell} px-6 py-8 lg:col-start-4 lg:col-span-2 lg:row-start-2`}>
        <Reveal className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={on ? buttonQuietOn : buttonPrimary}
              disabled={monk.status === "starting"}
              onClick={() => (on ? monk.panic() : monk.start())}
            >
              <Power className="size-4" aria-hidden="true" />
              {on
                ? "Audio is on (silence all)"
                : monk.status === "starting"
                  ? "Starting..."
                  : "Start audio"}
            </button>
            <button
              type="button"
              className={monk.midi === "on" ? buttonQuietOn : buttonQuiet}
              onClick={monk.enableMidi}
              disabled={monk.midi === "unsupported"}
            >
              <Mic className="size-4" aria-hidden="true" />
              {monk.midi === "on" ? "MIDI on" : "Use MIDI"}
            </button>
          </div>
          <output className="block text-sm text-gc-ink-soft">
            {monk.status === "error" && `Audio could not start: ${monk.error}`}
            {monk.status === "off" && "Audio stays off until you press the button."}
            {on && "Hold the XY pad, press keys A to K, or play the keys below."}
            {monk.midi === "unsupported" && " This browser has no Web MIDI."}
            {monk.midi === "denied" && " MIDI access was refused."}
            {monk.midi === "on" &&
              ` MIDI inputs: ${monk.midiInputs.length > 0 ? monk.midiInputs.join(", ") : "none found"}.`}
          </output>

          <div>
            <p className={`${caption} mb-3`}>Voice and envelope</p>
            <ParamsPanel />
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-gc-ink-soft">
              Pitch wheel
              <select
                value={monk.wheelMode}
                onChange={(e) => monk.setWheelMode(e.target.value as PitchBendMode)}
                className={field}
              >
                {PITCH_BEND_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-sm text-gc-ink-soft">
              Keys octave: {monk.octave >= 0 ? "+" : ""}
              {monk.octave} (Z down, X up), from {noteName(48 + monk.octave * 12)}
            </p>
          </div>
          <p className="max-w-[56ch] text-xs text-gc-muted">
            MIDI: note on and off, pitch wheel, CC1 vibrato, CC5 glide, CC7 level, CC12 delay, CC13
            voice. As in MonkSynth, the voice sounds an octave under the note number.
          </p>
        </Reveal>
      </div>

      <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-4 lg:row-start-3`}>
        <Reveal>
          <Keyboard />
        </Reveal>
      </div>
    </Sheet>
  )
}
