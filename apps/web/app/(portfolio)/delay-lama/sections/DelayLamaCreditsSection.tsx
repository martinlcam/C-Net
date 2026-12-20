import { caption, cell, Reveal, Sheet, SheetRails } from "../../components/Sheet"

const link =
  "text-gc-ink underline underline-offset-4 transition-colors duration-150 ease-snap hover:text-gc-heat-3"

/** Who the sound and the code come from. The licence text sits in the repo beside the port. */
export function DelayLamaCreditsSection() {
  return (
    <Sheet id="credits" label="Credits" rows="lg:grid-rows-[auto]">
      <SheetRails span="lg:row-span-1" art="notch" />
      <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-4 lg:row-start-1`}>
        <Reveal className="max-w-[72ch] space-y-3 text-sm text-gc-ink-soft leading-relaxed">
          <p className={caption}>Credits</p>
          <p>
            The synthesis engine, parameters, MIDI mapping, XY pad, monk animation timing and panel
            layout are ported from{" "}
            <a
              href="https://github.com/JonET/monksynth"
              target="_blank"
              rel="noopener noreferrer"
              className={link}
            >
              JonET/MonkSynth
            </a>
            , MIT licence, Copyright (c) 2026 Jonathan Taylor. The licence text is in the repository
            at{" "}
            <code className="font-mono text-xs">apps/web/app/(portfolio)/delay-lama/LICENSE</code>.
          </p>
          <p>
            MonkSynth is inspired by <em>Delay Lama</em>, the 2002 freeware plugin by{" "}
            <a
              href="http://www.audionerdz.nl/"
              target="_blank"
              rel="noopener noreferrer"
              className={link}
            >
              AudioNerdz
            </a>
            . Nothing from that plugin is on this page. Formant-wave-function synthesis is Xavier
            Rodet's technique (IRCAM). See also the{" "}
            <a href="/attributions" className={link}>
              attributions
            </a>{" "}
            page.
          </p>
        </Reveal>
      </div>
    </Sheet>
  )
}
