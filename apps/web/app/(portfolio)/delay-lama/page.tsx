"use client"

import { DEFAULT_SONG } from "@/lib/delay-lama/song"
import { caption, cell, Reveal, Sheet, SheetRails, SheetTitle } from "../components/Sheet"
import { FooterSection } from "../sections/FooterSection"
import { HeaderSection } from "../sections/HeaderSection"
import { LamaPanel } from "./components/LamaPanel"
import { OnScreenKeys } from "./components/OnScreenKeys"
import { PianoRoll } from "./components/PianoRoll"
import { SynthControls } from "./components/SynthControls"
import { useDelayLama } from "./lib/use-delay-lama"
import { useSequencer } from "./lib/use-sequencer"

const MONKSYNTH = "https://github.com/JonET/monksynth"
const AUDIONERDZ = "http://www.audionerdz.nl/"

const link =
  "text-gc-ink underline underline-offset-4 transition-colors duration-150 ease-snap hover:text-gc-heat-3"

/*
 * The monk on the left at his own size, what he can be told on the right, the keys under both,
 * then a sheet of his own for the piano roll and the credits. Nothing makes a sound until the
 * Start audio button, a key or the pad is pressed: browsers only start audio on a gesture.
 */
export default function DelayLamaPage() {
  const lama = useDelayLama()
  const seq = useSequencer(lama, DEFAULT_SONG)

  return (
    <div className="min-h-screen w-full">
      <HeaderSection />

      <Sheet id="delay-lama" rows="lg:grid-rows-[auto_auto_auto]" first>
        <SheetRails span="lg:row-span-3" art="pulse" />

        <div
          className={`${cell} flex flex-col justify-end gap-4 px-6 py-10 lg:col-start-2 lg:col-span-4 lg:row-start-1`}
        >
          <Reveal>
            <h1
              id="delay-lama-title"
              className="font-bold text-[56px] leading-[0.9] tracking-tight sm:text-[88px]"
            >
              Delay Lama
            </h1>
            <p className="mt-4 max-w-3xl text-base text-gc-ink-soft leading-relaxed">
              A singing monk for the browser: MonkSynth's FOF voice engine, ported to TypeScript and
              run in an AudioWorklet, behind the classic Delay Lama face. Drag across the pad under
              him to sing, play him from a MIDI keyboard or your computer keys, or write him a tune
              below.{" "}
              <a href="/delay-lama/writeup" className={link}>
                Read how it was ported
              </a>
              .
            </p>
          </Reveal>
        </div>

        <div
          className={`${cell} flex items-start justify-center px-4 py-8 lg:col-start-2 lg:col-span-2 lg:row-start-2`}
        >
          <LamaPanel lama={lama} />
        </div>

        <div className={`${cell} px-6 py-8 lg:col-start-4 lg:col-span-2 lg:row-start-2`}>
          <SynthControls lama={lama} />
        </div>

        <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-4 lg:row-start-3`}>
          <OnScreenKeys lama={lama} />
        </div>
      </Sheet>

      <Sheet id="delay-lama-roll" rows="lg:grid-rows-[96px_auto_auto]">
        <SheetRails span="lg:row-span-3" art="ledger" />
        <SheetTitle
          id="delay-lama-roll"
          title="Piano roll"
          note="1 to 4 bars, a 16th grid, a vowel per note"
        />

        <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-4 lg:row-start-2`}>
          <PianoRoll lama={lama} seq={seq} />
        </div>

        <div
          className={`${cell} grid gap-6 px-6 py-8 text-gc-ink-soft text-sm leading-relaxed md:grid-cols-3 lg:col-start-2 lg:col-span-4 lg:row-start-3`}
        >
          <div>
            <p className={`${caption} mb-2`}>The engine</p>
            <p>
              <a href={MONKSYNTH} target="_blank" rel="noopener noreferrer" className={link}>
                MonkSynth
              </a>{" "}
              by Jonathan Taylor (JonET), MIT licensed. The FOF voice, formants, glide, vibrato,
              envelope, unison and stereo delay here are a line-by-line port of its C engine and
              VST3 processor; its licence ships beside the ported code.
            </p>
          </div>
          <div>
            <p className={`${caption} mb-2`}>The monk</p>
            <p>
              Delay Lama, the original freeware plugin and its artwork, by{" "}
              <a href={AUDIONERDZ} target="_blank" rel="noopener noreferrer" className={link}>
                AudioNerdz
              </a>
              , 2002. The classic face, knobs and faders are theirs, as MonkSynth bundles them.
            </p>
          </div>
          <div>
            <p className={`${caption} mb-2`}>This page</p>
            <p>
              The web port, the piano roll and the WAV export are mine. Every credit is also on the{" "}
              <a href="/attributions" className={link}>
                attributions
              </a>{" "}
              page.
            </p>
          </div>
        </div>
      </Sheet>

      <FooterSection />
    </div>
  )
}
