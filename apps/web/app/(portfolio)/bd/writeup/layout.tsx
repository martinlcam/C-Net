import type { Metadata } from "next"

export const metadata: Metadata = {
  // spelled out in full: the /bd layout above sets a plain title, which ends the root's template
  title: { absolute: "Braindance: putting my brain on the internet · Martin Cam" },
  description:
    "How a Muse 2 headband, a Python BLE bridge, Redis pub/sub and a WebSocket relay put live EEG onto this site, and what went wrong along the way.",
  alternates: { canonical: "/bd/writeup" },
  openGraph: { title: "Braindance: putting my brain on the internet", url: "/bd/writeup" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
