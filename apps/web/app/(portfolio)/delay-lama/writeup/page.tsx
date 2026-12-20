"use client"

import type { ReactNode } from "react"
import { useGoodRagWithin } from "@/lib/use-good-rag-within"
import { ArticleSheet } from "../../components/ArticleSheet"
import { FooterSection } from "../../sections/FooterSection"
import { HeaderSection } from "../../sections/HeaderSection"

/*
 * A placeholder: the write-up is Martin's to write. The headings mark where its parts might go
 * and are as much a draft as the rest.
 */
export default function DelayLamaWriteupPage() {
  return (
    <div className="min-h-screen w-full">
      <HeaderSection />

      <ArticleSheet
        id="writeup"
        back={{ href: "/delay-lama", label: "Back to Delay Lama" }}
        byline="Martin / coming soon"
        title="Delay Lama: porting MonkSynth to the web"
        art="pulse"
      >
        <Prose>
          <p>Placeholder. The write-up for this project has not been written yet.</p>
        </Prose>

        <H2 spaced>Placeholder heading</H2>
        <Prose>
          <p>Placeholder text.</p>
        </Prose>

        <H2 spaced>Placeholder heading</H2>
        <Prose>
          <p>Placeholder text.</p>
        </Prose>
      </ArticleSheet>

      <FooterSection />
    </div>
  )
}

function Prose({ children }: { children: ReactNode }) {
  const ref = useGoodRagWithin<HTMLDivElement>()
  return (
    <div
      ref={ref}
      className="space-y-6 text-pretty font-satoshi text-gc-ink-soft text-lg leading-relaxed [&_em]:font-medium [&_em]:text-gc-ink [&_em]:not-italic"
    >
      {children}
    </div>
  )
}

function H2({ spaced = false, children }: { spaced?: boolean; children: ReactNode }) {
  return (
    <h2
      className={`mb-5 font-bold font-satoshi text-2xl text-gc-ink tracking-tight md:text-3xl ${spaced ? "mt-14" : ""}`}
    >
      {children}
    </h2>
  )
}
