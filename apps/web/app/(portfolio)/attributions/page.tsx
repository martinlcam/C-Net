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

export default function AttributionsPage() {
  return (
    <div className="flex min-h-screen w-full flex-col">
      <HeaderSection />

      <div className="flex-1">
        <Sheet id="attributions" rows="lg:grid-rows-[96px_auto]">
          <SheetRails span="lg:row-span-2" box="violet" block="blue" />
          <SheetTitle
            id="attributions"
            title="Attributions"
            note={`${attributions.length} packages`}
            index="OSS"
            as="h1"
          />
          <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-4 lg:row-start-2`}>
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
