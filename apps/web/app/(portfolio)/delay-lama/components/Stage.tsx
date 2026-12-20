"use client"

import { useState } from "react"
import { useMonk } from "../lib/audio/MonkContext"
import { PARAMS } from "../lib/dsp/params"
import type { Theme } from "../lib/theme"
import { safeUrl } from "../lib/theme"
import { Fader, Knob, u } from "./Controls"
import { MonkFace } from "./MonkFace"
import { XyPad } from "./XyPad"

const display = (id: string, v: number) => PARAMS.find((p) => p.id === id)?.display(v) ?? ""
const defaultOf = (id: string) => PARAMS.find((p) => p.id === id)?.default ?? 0

/**
 * MonkSynth's 360x510 panel, laid out as in editor.uidesc: the monk at (22, 4), the XY pad at
 * (96, 362), the vowel and pitch-bend faders around it, the delay fader at (102, 479) and the
 * portamento and head-size knobs at (21, 448) and (293, 447). It scales with its container.
 */
export function Stage({ theme }: Readonly<{ theme: Theme | null }>) {
  const monk = useMonk()
  const { params, state } = monk
  const [info, setInfo] = useState(false)
  const [padHeld, setPadHeld] = useState(false)
  const img = theme?.images ?? {}
  // while a note sounds (pad, keys, sequencer) the vowel the engine has reached is the truer reading
  const vowel = padHeld || state.noteActive ? state.vowel : params.vowel

  return (
    <div
      data-stage
      className="@container relative mx-auto aspect-[360/510] w-full max-w-[420px] select-none overflow-hidden rounded-lg border border-gc-ink"
    >
      {img.background ? (
        // biome-ignore lint/performance/noImgElement: a theme's panel picture at its own size
        <img
          src={img.background.src}
          alt=""
          draggable={false}
          className="absolute inset-0 size-full"
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{ background: "linear-gradient(180deg,#7a2b1b 0%,#5a1d14 60%,#3a120c 100%)" }}
        />
      )}

      <MonkFace noteActive={state.noteActive} vowel={state.vowel} strip={img.monkStrip} />

      <button
        type="button"
        aria-label="About this theme"
        aria-expanded={info}
        onClick={() => setInfo((v) => !v)}
        className={`absolute rounded-lg outline-none focus-visible:shadow-[0_0_0_2px_var(--color-gc-blue)] ${
          img.background
            ? ""
            : "border border-white/30 bg-black/20 font-serif text-[#f6e7c1] italic"
        }`}
        style={{ left: u(285), top: u(298), width: u(39), height: u(35), fontSize: u(18) }}
      >
        {img.background ? null : "i"}
      </button>

      <XyPad
        onDown={(pitch, v) => {
          setPadHeld(true)
          monk.xyOn(pitch, v)
        }}
        onMove={monk.xyMove}
        onUp={() => {
          setPadHeld(false)
          monk.xyOff()
        }}
      />

      <Fader
        label="Vowel"
        orientation="vertical"
        width={10}
        height={89}
        style={{ left: u(86), top: u(358) }}
        value={vowel}
        defaultValue={defaultOf("vowel")}
        text={display("vowel", vowel)}
        onChange={(v) => monk.setParam("vowel", v)}
        handle={img.faderSmRight}
        handleSize={{ w: 12, h: 8 }}
      />
      <Fader
        label="Pitch bend"
        orientation="horizontal"
        width={175}
        height={10}
        style={{ left: u(91), top: u(352) }}
        value={params.pitchBend}
        defaultValue={defaultOf("pitchBend")}
        text={`${display("pitchBend", params.pitchBend)} semitones`}
        onChange={(v) => monk.setParam("pitchBend", v)}
        handle={img.faderSmDown}
        handleSize={{ w: 8, h: 12 }}
      />
      <Fader
        label="Delay"
        orientation="horizontal"
        width={155}
        height={22}
        style={{ left: u(102), top: u(479) }}
        value={params.delay}
        defaultValue={defaultOf("delay")}
        text={display("delay", params.delay)}
        onChange={(v) => monk.setParam("delay", v)}
        handle={img.faderLarge}
        handleSize={{ w: 16, h: 22 }}
      />
      <Knob
        label="Portamento"
        style={{ left: u(21), top: u(448) }}
        value={params.portTime}
        defaultValue={defaultOf("portTime")}
        text={display("portTime", params.portTime)}
        onChange={(v) => monk.setParam("portTime", v)}
        strip={img.knobLeft}
      />
      <Knob
        label="Head size"
        style={{ left: u(293), top: u(447) }}
        value={params.headSize}
        defaultValue={defaultOf("headSize")}
        text={`${display("headSize", params.headSize)} cm`}
        onChange={(v) => monk.setParam("headSize", v)}
        strip={img.knobRight}
      />

      {info && (
        <button
          type="button"
          aria-label="Close"
          onClick={() => setInfo(false)}
          className="absolute inset-0 flex items-center justify-center bg-black/60 outline-none"
        >
          {img.info ? (
            // biome-ignore lint/performance/noImgElement: a theme's own overlay picture
            <img
              src={img.info.src}
              alt={theme ? `About ${theme.info.name}` : ""}
              className="max-w-none"
              style={{ width: u(img.info.width), height: u(img.info.height) }}
            />
          ) : (
            <span
              className="block max-w-[80%] rounded-lg bg-gc-page p-4 text-left text-gc-ink"
              style={{ fontSize: u(13) }}
            >
              <span className="block font-semibold">{theme?.info.name ?? "Plain monk"}</span>
              {theme?.info.author && <span className="block">by {theme.info.author}</span>}
              {theme?.info.description && (
                <span className="mt-2 block text-gc-ink-soft">{theme.info.description}</span>
              )}
              {safeUrl(theme?.info.url) && (
                <span className="mt-2 block break-all text-gc-ink-soft">{theme?.info.url}</span>
              )}
            </span>
          )}
        </button>
      )}
    </div>
  )
}
