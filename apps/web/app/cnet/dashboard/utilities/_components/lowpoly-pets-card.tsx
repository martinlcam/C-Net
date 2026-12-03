"use client"

import { ArrowRight, PawPrint } from "lucide-react"
import Link from "next/link"
import { btn } from "../lowpoly-pets/_components/styles"
import { ToolCard } from "./tool-card"

/** Low Poly Pets is a whole page of its own; this card opens it. */
export function LowPolyPetsCard() {
  return (
    <ToolCard
      icon={PawPrint}
      tint="bg-gc-violet/25 text-gc-violet"
      title="Low Poly Pets"
      blurb="Turn a photo of your pet into a low-poly sticker"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-gc-faint text-sm">
          Made by <span className="text-gc-ink">@jeanxcrj</span>. Your pets save to your vault.
        </p>
        <Link href="/cnet/dashboard/utilities/lowpoly-pets" className={btn}>
          Open
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </ToolCard>
  )
}
