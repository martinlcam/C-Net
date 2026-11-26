import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "BFIDA*: a peg-solitaire solver you can play and watch",
  description:
    "An interactive peg solitaire board and a step-by-step animation of Bidirectional BFIDA* (Barker and Korf, AAAI 2012) finding a single-peg solution.",
  alternates: { canonical: "/bfida" },
  openGraph: { title: "BFIDA*: a peg-solitaire solver you can play and watch", url: "/bfida" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
