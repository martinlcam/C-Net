import { caption, cell, Reveal, Sheet, SheetRails } from "../../components/Sheet"
import { buttonPrimary, buttonQuiet } from "../components/ui"

const FACTS = [
  { key: "engine", value: "FOF synthesis" },
  { key: "runs in", value: "AudioWorklet" },
  { key: "input", value: "XY, keys, MIDI" },
  { key: "backend", value: "none" },
]

/** The opening sheet: the name, a few facts, and the ways down the page. */
export function DelayLamaHeroSection() {
  return (
    <Sheet id="delay-lama" rows="lg:grid-rows-[auto_auto]" first={[3]}>
      <SheetRails span="lg:row-span-2" art="pulse" />

      <div
        className={`${cell} flex flex-col justify-center px-6 py-12 lg:col-start-2 lg:col-span-3 lg:row-start-1`}
      >
        <Reveal>
          <h1
            id="delay-lama-title"
            className="font-bold text-[56px] leading-[0.9] tracking-tight sm:text-[88px] lg:text-[clamp(88px,10vw,160px)]"
          >
            Delay Lama
          </h1>
          <p className="mt-4 font-medium text-2xl tracking-tight">
            A monk-voiced synth in the browser
          </p>
        </Reveal>
      </div>

      <div className={`${cell} flex flex-col lg:col-start-5 lg:row-start-1`}>
        <div
          className="h-24 border-gc-ink border-b bg-gc-blue lg:-mt-(--sh-reach) lg:h-[calc(6rem+var(--sh-reach))]"
          aria-hidden="true"
        />
        <dl className="flex flex-1 flex-col justify-center gap-3 px-6 py-8">
          {FACTS.map((fact) => (
            <div key={fact.key} className="flex items-baseline justify-between gap-4">
              <dt className={caption}>{fact.key}</dt>
              <dd className="font-mono text-sm uppercase tracking-[0.08em]">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-4 lg:row-start-2`}>
        <Reveal className="max-w-[64ch] text-base text-gc-ink-soft leading-relaxed xl:text-lg">
          <p>
            A monophonic vocal synth that sounds like a monk chanting, built from
            formant-wave-function grains. Its engine is a TypeScript port of{" "}
            <a
              href="https://github.com/JonET/monksynth"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gc-ink underline underline-offset-4 transition-colors duration-150 ease-snap hover:text-gc-heat-3"
            >
              MonkSynth
            </a>{" "}
            by Jonathan Taylor (MIT), which is inspired by AudioNerdz's 2002 plugin Delay Lama.
            Sound starts when you press the button below.
          </p>
          <div className="flex flex-wrap gap-2 pt-6 text-sm">
            <a href="#play" className={buttonPrimary}>
              Play it
            </a>
            <a href="#sequencer" className={buttonQuiet}>
              Sequencer
            </a>
            <a href="/delay-lama/writeup" className={buttonQuiet}>
              Write-up
            </a>
          </div>
        </Reveal>
      </div>
    </Sheet>
  )
}
