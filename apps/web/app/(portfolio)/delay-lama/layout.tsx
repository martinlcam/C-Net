import { pageMetadata } from "@/lib/page-metadata"

export const metadata = pageMetadata({
  title: "Delay Lama: a singing monk in the browser",
  cardTitle: "Delay Lama: a singing monk in the browser",
  description:
    "A web port of MonkSynth, the open-source FOF vocal synth after AudioNerdz's Delay Lama (2002): an AudioWorklet engine behind the classic monk, played from MIDI, the keyboard or a small piano roll.",
  path: "/delay-lama",
  image: "file",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
