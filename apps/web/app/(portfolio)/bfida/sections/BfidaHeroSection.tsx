import Image from "next/image"
import { RaggedBlock } from "../../components/RaggedBlock"
import { caption, cell, Reveal, Sheet, SheetRails } from "../../components/Sheet"

/* the algorithms BFIDA* descends from, oldest first */
const LINEAGE = [
  { year: "1968", name: "A*" },
  { year: "1985", name: "IDA*" },
  { year: "2006", name: "BFHS" },
  { year: "2012", name: "BFIDA*" },
]

const PAPER = "/papers/bfida-peg-solitaire.pdf"

const links = [
  { label: "Play it", href: "#play" },
  { label: "Leaderboard", href: "#leaderboard" },
  { label: "Watch the algorithm", href: "#solver" },
  { label: "Read the paper", href: PAPER, external: true },
]

/*
 * The page's opening sheet, cut into boxes by shared lines: the name across
 * three columns with a narrow column of facts beside it, then a photo of a
 * board next to the story, which ends in the ways further into the page.
 */
export function BfidaHeroSection() {
  return (
    <Sheet id="bfida" rows="lg:grid-rows-[auto_auto]" first={[3]}>
      <SheetRails span="lg:row-span-2" art="pillar" />

      {/* the name */}
      <div
        className={`${cell} flex flex-col justify-center px-6 py-12 lg:col-start-2 lg:col-span-3 lg:row-start-1`}
      >
        <Reveal>
          <h1
            id="bfida-title"
            className="font-bold text-[64px] leading-[0.9] tracking-tight sm:text-[96px] lg:text-[clamp(96px,11vw,176px)]"
          >
            BFIDA<span className="text-gc-heat-2">*</span>
          </h1>
          <p className="mt-4 font-medium text-2xl tracking-tight">
            Bidirectional Breadth-First Iterative Deepening A*
          </p>
        </Reveal>
      </div>

      {/* facts: a colour block over the lineage */}
      <div className={`${cell} flex flex-col lg:col-start-5 lg:row-start-1`}>
        {/* the block climbs out of the sheet to the masthead's rule, between the two lines that do */}
        <div
          className="h-24 border-gc-ink border-b bg-gc-blue lg:-mt-(--sh-reach) lg:h-[calc(6rem+var(--sh-reach))]"
          aria-hidden="true"
        />
        <dl className="flex flex-1 flex-col justify-center gap-3 px-6 py-8">
          {LINEAGE.map((step) => (
            <div key={step.year} className="flex items-baseline justify-between gap-4">
              <dt className={caption}>{step.year}</dt>
              <dd className="font-mono text-sm uppercase tracking-[0.08em]">{step.name}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* a real board: marbles on marble */}
      <div className={`${cell} flex items-center justify-center p-6 lg:col-start-2 lg:row-start-2`}>
        <Image
          src="/images/bfida-board.webp"
          alt="A round black marble peg solitaire board set with polished stone marbles, the centre hole empty"
          width={894}
          height={634}
          sizes="(min-width: 1024px) 22vw, 90vw"
          className="h-auto w-full max-w-sm"
        />
      </div>

      {/* the story */}
      <div className={`${cell} px-6 py-8 lg:col-start-3 lg:col-span-3 lg:row-start-2`}>
        <Reveal className="text-base text-gc-ink-soft leading-relaxed xl:text-lg">
          {/* the paragraphs stack, each running the full width of the box */}
          <RaggedBlock className="space-y-4">
            <p>
              Ever since I was young, I remember a 37-hole peg solitaire board tucked away in the
              drawer of my grandma's couch table -- a small wooden board covered in cool glass
              marbles, with the one in the middle always missing. I'd jump marble over marble, watch
              the pile shrink, and try to leave just one in the center. To this day I have never
              managed it. Turns out the 37-hole European board, with a center-empty start, has no
              single-peg-in-the-center solution at all - a 3-colour parity argument proves it - so
              it was impossible the whole time anyways 😨. Anyways, here's how you solve it.
            </p>
            <p>
              Peg solitaire turns out to be a beloved playground for{" "}
              <span className="font-medium text-gc-ink">classical AI heuristic search</span>. The
              algorithm that powers the demo below,{" "}
              <em>Bidirectional Breadth-First Iterative Deepening A*</em>, sits on a lineage that
              goes back to A* (1968), Korf's IDA* (1985), and Zhou and Hansen's breadth-first
              heuristic search (2006) - foundational symbolic-AI work from the era before deep
              learning ate the world. In 2012 Barker and Korf combined them into a bidirectional
              variant that solves a board in seconds where previous state-of-the-art took an hour.
            </p>
            <p>
              <a
                href={PAPER}
                target="_blank"
                rel="noopener noreferrer"
                className="text-gc-ink underline underline-offset-4 transition-colors duration-150 ease-snap hover:text-gc-heat-3"
              >
                Barker and Korf (2012), "Solving Peg Solitaire with Bidirectional BFIDA*"
              </a>{" "}
              - AAAI 2012. The board layouts, pseudocode, and pruning ideas in the visualizer below
              all come from this paper.
            </p>
          </RaggedBlock>
          <div className="flex flex-wrap gap-2 pt-6 text-sm">
            {links.map((link, index) => (
              <a
                key={link.href}
                href={link.href}
                {...(link.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className={`inline-flex h-10 items-center rounded-lg px-4 font-medium outline-none transition-[background-color,border-color,box-shadow] duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)] ${
                  index === 0
                    ? "bg-gc-ink text-gc-paper hover:bg-gc-ink-soft"
                    : "border border-gc-surface-hover text-gc-ink hover:border-gc-ink"
                }`}
              >
                {link.label}
              </a>
            ))}
          </div>
        </Reveal>
      </div>
    </Sheet>
  )
}
