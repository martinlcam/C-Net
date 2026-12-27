import raw from "@/generated/attributions.json"
import { pageMetadata } from "@/lib/page-metadata"
import { Sheet, SheetRails, SheetTitle } from "../components/Sheet"
import { cell } from "../components/sheet-styles"
import { FooterSection } from "../sections/FooterSection"
import { HeaderSection } from "../sections/HeaderSection"
import { type Attribution, AttributionsList } from "./AttributionsList"

export const metadata = pageMetadata({
  title: "Open source attributions",
  cardTitle: "Open source attributions",
  description: "Third-party packages C-Net's frontend depends on, and their licenses.",
  path: "/attributions",
})

const attributions = raw as Attribution[]

/* Things in the repository that are not packages and are not ours: each keeps its owner's terms. */
const ASSETS: { name: string; use: string; owner: string; terms: string; href?: string }[] = [
  {
    name: "Satoshi",
    use: "The site's typeface",
    owner: "Indian Type Foundry",
    terms: "ITF Free Font License",
    href: "https://www.fontshare.com/fonts/satoshi",
  },
  {
    name: "Solving Peg Solitaire with Bidirectional BFIDA*",
    use: "The paper the solver page is built on, offered there as a PDF",
    owner: "Joseph K. Barker and Richard E. Korf, AAAI 2012",
    terms: "Copyright the authors and AAAI",
  },
  {
    name: "MonkSynth",
    use: "The voice engine and plugin logic the Delay Lama page ports to TypeScript",
    owner: "Jonathan Taylor (JonET), 2026",
    terms: "MIT",
    href: "https://github.com/JonET/monksynth",
  },
  {
    name: "Delay Lama",
    use: "The original plugin, and the classic monk, knob and fader artwork on the Delay Lama page, as MonkSynth bundles it",
    owner: "AudioNerdz, 2002",
    terms: "Copyright AudioNerdz; freeware artwork",
    href: "http://www.audionerdz.nl/",
  },
  {
    name: "Console sounds on the Jackbox shelf",
    use: "Six short clips cut from field recordings on Freesound (docs/jackbox.md lists each): a game cartridge going into a console and coming out of a handheld, a keyboard key, a toaster oven's bell and a relay",
    owner: "CrimsonGalaxies, DexD73, Foxfire-, sethlind and JoontheFloof",
    terms: "CC0 1.0",
    href: "https://freesound.org/",
  },
  {
    name: "Jackbox Games covers and title logos on the Jackbox shelf",
    use: "The cover art of The Jackbox Party Pack 1 to 11, each cut down from its Steam library picture to fit a cartridge label; and, for the boxes on the shelf, the Steam title logos and library artwork of The Jackbox Party Pack 1 to 12, The Jackbox Party Starter, The Jackbox Naughty Pack, The Jackbox Survey Scramble, Quiplash, Quiplash 2 InterLASHional and Drawful 2, with the Party Pack 7, Quiplash 2 InterLASHional and Quiplash 3 wordmarks and the Quiplash 3 splash art from jackboxgames.com, the logos cut into their pieces and rearranged, all traced in flat colours, on the private, sign-in-only shelf (docs/jackbox.md lists each)",
    owner: "Jackbox Games, Inc.",
    terms: "Copyright Jackbox Games; all rights reserved",
    href: "https://www.jackboxgames.com/",
  },
]

export default function AttributionsPage() {
  return (
    <div className="flex min-h-screen w-full flex-col">
      <HeaderSection />

      <div className="flex-1">
        <Sheet id="attributions" rows="lg:grid-rows-[96px_auto]" first>
          <SheetRails span="lg:row-span-2" art="index" />
          <SheetTitle
            id="attributions"
            title="Attributions"
            note={`${attributions.length} packages`}
            index="OSS"
            as="h1"
          />
          <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-4 lg:row-start-2`}>
            <h2 className="mb-2 font-medium text-gc-ink text-lg">Fonts and other work</h2>
            <p className="mb-6 max-w-[52ch] text-base text-gc-ink-soft leading-relaxed">
              These are not covered by C-Net's own license. They belong to the people named.
            </p>
            <ul className="space-y-3">
              {ASSETS.map((asset) => (
                <li
                  key={asset.name}
                  className="rounded-lg border border-gc-surface-hover bg-gc-paper p-5"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h3 className="font-medium text-gc-ink text-sm">
                      {asset.href ? (
                        <a
                          href={asset.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline-offset-4 outline-none hover:underline focus-visible:underline"
                        >
                          {asset.name}
                        </a>
                      ) : (
                        asset.name
                      )}
                    </h3>
                    <span className="rounded-full bg-gc-surface px-2.5 py-0.5 text-gc-ink-soft text-xs">
                      {asset.terms}
                    </span>
                  </div>
                  <p className="mt-2 text-gc-ink-soft text-sm">
                    {asset.use}. {asset.owner}.
                  </p>
                </li>
              ))}
            </ul>

            <h2 className="mt-12 mb-2 font-medium text-gc-ink text-lg">Packages</h2>
            <p className="mb-8 max-w-[52ch] text-base leading-relaxed text-gc-ink-soft">
              C-Net's frontend is built on the work below. Each package links to its source and
              carries its license.
            </p>
            <AttributionsList attributions={attributions} />
          </div>
        </Sheet>
      </div>

      <FooterSection />
    </div>
  )
}
