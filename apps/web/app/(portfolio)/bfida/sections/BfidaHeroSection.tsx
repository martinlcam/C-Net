import { caption, cell, Reveal, Sheet, SheetRails } from "../../components/Sheet"

export function BfidaHeroSection() {
  return (
    <Sheet id="bfida" rows="lg:grid-rows-[auto]">
      <SheetRails span="lg:row-span-1" box="violet" block="green" />
      <div className={`${cell} px-6 py-14 md:py-20 lg:col-start-2 lg:col-span-4 lg:row-start-1`}>
        <Reveal className="max-w-4xl">
          <p className={`${caption} mb-6`}>An interactive demo</p>
          <h1
            id="bfida-title"
            className="text-[56px] sm:text-[72px] md:text-[96px] font-bold mb-10 tracking-tight leading-[0.95]"
          >
            BFIDA
            <span className="text-gc-heat-2">*.</span>
          </h1>

          <div className="space-y-5 text-base md:text-lg text-gc-ink-soft leading-relaxed max-w-3xl">
            <p>
              Ever since I was young, I remember a 37-hole peg solitaire board tucked away in the
              drawer of my grandma's couch table -- a small wooden board covered in cool glass
              marbles, with the one in the middle always missing. I'd jump marble over marble, watch
              the pile shrink, and try to leave just one in the center. To this day I have never
              managed it. Turns out the 37-hole European board, with a center-empty start, has no
              single-peg-in-the-center solution at all - a 3-colour parity argument proves it - so
              my younger self was chasing the impossible. This page is my second attempt.
            </p>
            <p>
              Peg solitaire turns out to be a beloved playground for{" "}
              <span className="text-gc-ink font-medium">classical AI heuristic search</span>. The
              algorithm that powers the demo below,{" "}
              <em>Bidirectional Breadth-First Iterative Deepening A*</em>, sits on a lineage that
              goes back to A* (1968), Korf's IDA* (1985), and Zhou and Hansen's breadth-first
              heuristic search (2006) - foundational symbolic-AI work from the era before deep
              learning ate the world. In 2012 Barker and Korf combined them into a bidirectional
              variant that solves a board in seconds where previous state-of-the-art took an hour.
            </p>
            <p>
              <a
                href="/papers/bfida-peg-solitaire.pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="text-gc-ink underline underline-offset-4 transition-colors duration-150 ease-snap hover:text-gc-heat-3"
              >
                Barker and Korf (2012), "Solving Peg Solitaire with Bidirectional BFIDA*"
              </a>{" "}
              - AAAI 2012. The board layouts, pseudocode, and pruning ideas in the visualizer below
              all come from this paper.
            </p>
          </div>

          <div className="mt-10 flex flex-wrap gap-2 text-sm">
            <a
              href="#play"
              className="inline-flex h-10 items-center rounded-full bg-gc-ink px-4 font-medium text-gc-paper outline-none transition-[background-color,box-shadow] duration-150 ease-snap hover:bg-gc-ink-soft focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]"
            >
              Play it
            </a>
            <a
              href="#solver"
              className="inline-flex h-10 items-center rounded-full border border-gc-surface-hover px-4 font-medium text-gc-ink outline-none transition-[border-color,box-shadow] duration-150 ease-snap hover:border-gc-ink focus-visible:border-gc-ink"
            >
              Watch the algorithm
            </a>
          </div>
        </Reveal>
      </div>
    </Sheet>
  )
}
