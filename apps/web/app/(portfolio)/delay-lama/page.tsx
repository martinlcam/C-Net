"use client"

import { cell, Reveal, Sheet, SheetRails, SheetTitle } from "../components/Sheet"
import { FooterSection } from "../sections/FooterSection"
import { HeaderSection } from "../sections/HeaderSection"
import { EngineNotice } from "./components/EngineNotice"
import { LamaPanel } from "./components/LamaPanel"
import { Note } from "./components/Note"
import { OnScreenKeys } from "./components/OnScreenKeys"
import { PianoRoll } from "./components/PianoRoll"
import { buttonDark, buttonLine, SynthControls } from "./components/SynthControls"
import { DEMO_SONG } from "./lib/demo-song"
import { useDelayLama } from "./lib/use-delay-lama"
import { useSequencer } from "./lib/use-sequencer"

const MONKSYNTH = "https://github.com/JonET/monksynth"
const AUDIONERDZ = "http://www.audionerdz.nl/"

/* a credit's name: a plain heading, not a spaced caption */
const credit = "mb-2 font-semibold text-gc-ink text-sm"

const link =
  "text-gc-ink underline underline-offset-4 transition-colors duration-150 ease-snap hover:text-gc-heat-3"

/*
 * The monk on the left at his own size, what he can be told on the right, then a sheet of his
 * own for the piano roll, the keys under it and the credits. Short notes beside each part say
 * where the monk came from. Nothing makes a sound until the
 * Start audio button, a key or the pad is pressed: browsers only start audio on a gesture.
 */
export default function DelayLamaPage() {
  const lama = useDelayLama()
  const seq = useSequencer(lama, DEMO_SONG)

  return (
    <div className="min-h-screen w-full">
      <HeaderSection />

      <Sheet id="delay-lama" rows="lg:grid-rows-[auto_auto]" first>
        <SheetRails span="lg:row-span-2" art="lama" />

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
              below.
            </p>
          </Reveal>
        </div>

        {/* on a phone the panel runs edge to edge, so the cell drops its side padding there and
            the words above it keep the intro's */}
        <div
          className={`${cell} flex min-w-0 flex-col items-center gap-6 px-0 py-8 sm:px-4 lg:col-start-2 lg:col-span-2 lg:row-start-2`}
        >
          <div className="flex w-full max-w-md flex-col gap-4 px-6 sm:px-0">
            <Note plain>
              He began in 2002 with three audio students in Utrecht, in the Netherlands, who were
              trying out vocal synthesis. One heard a singing monk in it, which suited his interest
              in Tibetan Buddhism, and Frank, an animation student, built the 3D monk. They gave him
              away free under the name AudioNerdz.
            </Note>
            {/* kept once audio is on, saying so, so the panel under it does not jump */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 lg:hidden">
              <button
                type="button"
                className={lama.audioOn ? buttonLine : buttonDark}
                onClick={() => void lama.start()}
                data-testid="lama-start-top"
              >
                {lama.audioOn ? "Audio on" : "Start audio"}
              </button>
              <span className="text-gc-muted text-sm">
                {lama.audioOn ? "Touch the pad under him to sing" : "or touch the pad under him"}
              </span>
            </div>
          </div>
          <LamaPanel lama={lama} />
        </div>

        <div
          className={`${cell} flex min-w-0 flex-col gap-6 px-6 py-8 lg:col-start-4 lg:col-span-2 lg:row-start-2`}
        >
          <EngineNotice lama={lama} />
          <SynthControls lama={lama} />
        </div>
      </Sheet>

      <Sheet id="delay-lama-roll" rows="lg:grid-rows-[96px_auto_auto_auto]">
        <SheetRails span="lg:row-span-4" art="lamaRoll" />
        <SheetTitle id="delay-lama-roll" title="Piano roll" />

        {/* min-w-0: the roll scrolls in its own box, so it must not widen the sheet on a phone.
            The negative margin lays the box over the line under the title, so none is drawn */}
        <div
          className={`${cell} flex min-w-0 flex-col gap-6 px-3 py-8 sm:px-6 lg:col-start-2 lg:col-span-4 lg:row-start-2 -mt-(--sh-dp)`}
        >
          <EngineNotice lama={lama} />
          <PianoRoll lama={lama} seq={seq} />
          <Note plain className="max-w-3xl px-3 sm:px-0">
            The demo is why many people know him. Word of the plugin spread to video-game music and
            to long held notes behind songs, but it was last updated around 2004 and in time stopped
            running on most computers, living on mostly as a meme, until in 2014 the monk sang the
            hook of a worldwide hit. Load demo brings the tune back after you clear it.
          </Note>
        </div>

        <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-4 lg:row-start-3`}>
          <OnScreenKeys lama={lama} />
        </div>

        <div
          className={`${cell} grid gap-6 px-6 py-8 text-gc-ink-soft text-sm leading-relaxed md:grid-cols-3 lg:col-start-2 lg:col-span-4 lg:row-start-4`}
        >
          <div>
            <h3 className={credit}>The engine</h3>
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
            <h3 className={credit}>The monk</h3>
            <p>
              Delay Lama, the original freeware plugin and its artwork, by{" "}
              <a href={AUDIONERDZ} target="_blank" rel="noopener noreferrer" className={link}>
                AudioNerdz
              </a>
              , 2002. The classic face, knobs and faders are theirs, as MonkSynth bundles them.
            </p>
          </div>
          <div>
            <h3 className={credit}>This page</h3>
            <p>
              The web port, the piano roll and the WAV export are mine. Every credit is also on the{" "}
              <a href="/attributions" className={link}>
                attributions
              </a>{" "}
              page.
            </p>
          </div>
          <Note className="md:col-span-3">
            The makers left the project behind after school. Their site, audionerdz.nl, still looks
            as it did in 2004 and asks everyone who downloads the plugin to donate in support of
            Tibet. MonkSynth, JonET's free modern remake, is what this page runs.
          </Note>
        </div>
      </Sheet>

      <FooterSection />
    </div>
  )
}
