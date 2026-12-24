import { pageMetadata } from "@/lib/page-metadata"

export const metadata = pageMetadata({
  title: "BFIDA*: a peg-solitaire solver you can play and watch",
  cardTitle: "BFIDA*: a peg-solitaire solver you can play and watch",
  description:
    "An interactive peg solitaire board and a step-by-step animation of Bidirectional BFIDA* (Barker and Korf, AAAI 2012) finding a single-peg solution.",
  path: "/bfida",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
