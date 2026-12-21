import type { Metadata } from "next"

export const metadata: Metadata = {
  // spelled out in full: the /delay-lama layout above sets a plain title, which ends the root's
  // template
  title: { absolute: "Delay Lama: porting MonkSynth to the web | Martin Cam" },
  description:
    "Notes on porting MonkSynth, a FOF vocal synth after Delay Lama, to an AudioWorklet.",
  alternates: { canonical: "/delay-lama/writeup" },
  openGraph: { title: "Delay Lama: porting MonkSynth to the web", url: "/delay-lama/writeup" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
