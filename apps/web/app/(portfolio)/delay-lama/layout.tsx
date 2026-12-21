import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Delay Lama: a singing monk in the browser",
  description:
    "A web port of MonkSynth, the open-source FOF vocal synth after AudioNerdz's Delay Lama (2002): an AudioWorklet engine behind the classic monk, played from MIDI, the keyboard or a small piano roll.",
  alternates: { canonical: "/delay-lama" },
  openGraph: { title: "Delay Lama: a singing monk in the browser", url: "/delay-lama" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
