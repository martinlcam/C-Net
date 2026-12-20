"use client"

import { FooterSection } from "../sections/FooterSection"
import { HeaderSection } from "../sections/HeaderSection"
import { MonkProvider } from "./lib/audio/MonkContext"
import { DelayLamaCreditsSection } from "./sections/DelayLamaCreditsSection"
import { DelayLamaHeroSection } from "./sections/DelayLamaHeroSection"
import { DelayLamaSequencerSection } from "./sections/DelayLamaSequencerSection"
import { DelayLamaSynthSection } from "./sections/DelayLamaSynthSection"

export default function DelayLamaPage() {
  return (
    <div className="min-h-screen w-full">
      <HeaderSection />
      <MonkProvider>
        <DelayLamaHeroSection />
        <DelayLamaSynthSection />
        <DelayLamaSequencerSection />
      </MonkProvider>
      <DelayLamaCreditsSection />
      <FooterSection />
    </div>
  )
}
