import type { Metadata } from "next"

export const metadata: Metadata = {
  // spelled out in full: the /delay-lama layout above sets a plain title, which ends the root's template
  title: { absolute: "Delay Lama: write-up | Martin Cam" },
  description: "The write-up for Delay Lama, a monk-voiced synth in the browser.",
  alternates: { canonical: "/delay-lama/writeup" },
  openGraph: { title: "Delay Lama: write-up", url: "/delay-lama/writeup" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
