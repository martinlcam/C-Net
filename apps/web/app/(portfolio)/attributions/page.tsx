import type { Metadata } from "next"
import raw from "@/generated/attributions.json"
import { Sheet, SheetRails, SheetTitle } from "../components/Sheet"
import { cell } from "../components/sheet-styles"
import { FooterSection } from "../sections/FooterSection"
import { HeaderSection } from "../sections/HeaderSection"
import { type Attribution, AttributionsList } from "./AttributionsList"

export const metadata: Metadata = {
  title: "Open source attributions",
  description: "Third-party packages C-Net's frontend depends on, and their licenses.",
  alternates: { canonical: "/attributions" },
}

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
    name: "GettingOutImpatient",
    use: "Bugcat's mew when he is picked up, and his hmph when he sulks",
    owner: "Heismark, on Wikimedia Commons",
    terms: "Public domain",
    href: "https://commons.wikimedia.org/wiki/File:GettingOutImpatient.ogg",
  },
  {
    name: "Meow of a pleading cat",
    use: "Bugcat's whimper after a long carry",
    owner: "Heismark, on Wikimedia Commons",
    terms: "Public domain",
    href: "https://commons.wikimedia.org/wiki/File:Meow_of_a_pleading_cat.oga",
  },
  {
    name: "Νιάου, noise reduced",
    use: "Bugcat's chirp when he is patted",
    owner: "Tsester, on Wikimedia Commons",
    terms: "CC0",
    href: "https://commons.wikimedia.org/wiki/File:2015-11-24.%CE%BD%CE%B9%CE%B1%CE%BF%CF%8D%CF%81%CE%B9%CF%83%CE%BC%CE%B1.%CE%9D%CE%B9%CE%AC%CE%BF%CF%85.noise_reduced.flac",
  },
  {
    name: "Meow of a Siamese cat",
    use: "Bugcat's grumble when he is woken",
    owner: "freemaster2, on Wikimedia Commons",
    terms: "CC0",
    href: "https://commons.wikimedia.org/wiki/File:Meow_of_a_Siamese_cat_-_freemaster2.wav",
  },
  {
    name: "Cat hissing",
    use: "Bugcat's hiss when he is angry",
    owner: "Zabuhailo, on Wikimedia Commons",
    terms: "CC0",
    href: "https://commons.wikimedia.org/wiki/File:Cat_hissing_-_Zabuhailo.wav",
  },
  {
    name: "Purring cat",
    use: "Bugcat's purr",
    owner: "Mysid, on Wikimedia Commons",
    terms: "Public domain",
    href: "https://commons.wikimedia.org/wiki/File:Purring_cat.oga",
  },
  {
    name: "Dull thud",
    use: "The thud when Bugcat lands",
    owner: "gregoryweir, on Wikimedia Commons",
    terms: "Public domain",
    href: "https://commons.wikimedia.org/wiki/File:Dull_thud.ogg",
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
