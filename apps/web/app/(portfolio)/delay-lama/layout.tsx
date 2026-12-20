import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Delay Lama: a monk-voiced synth in the browser",
  description:
    "A vocal synthesizer that sounds like a chanting monk, running entirely in the browser: a TypeScript port of MonkSynth's formant-wave-function engine in an AudioWorklet, with an XY pad, Web MIDI and a small sequencer.",
  alternates: { canonical: "/delay-lama" },
  openGraph: { title: "Delay Lama: a monk-voiced synth in the browser", url: "/delay-lama" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
