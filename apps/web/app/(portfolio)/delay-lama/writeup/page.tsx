"use client"

import { ArticleSheet } from "../../components/ArticleSheet"
import { FooterSection } from "../../sections/FooterSection"
import { HeaderSection } from "../../sections/HeaderSection"

/* Placeholder: Martin writes this page. */
export default function DelayLamaWriteupPage() {
  return (
    <div className="min-h-screen w-full">
      <HeaderSection />

      <ArticleSheet
        id="writeup"
        back={{ href: "/delay-lama", label: "Back to Delay Lama" }}
        byline="Martin / date to come"
        title="Delay Lama: title to come"
        art="pulse"
      >
        <div className="space-y-5 text-base text-gc-ink-soft leading-relaxed">
          <p>Write-up to come.</p>
        </div>
      </ArticleSheet>

      <FooterSection />
    </div>
  )
}
