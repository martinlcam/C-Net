import { pageMetadata } from "@/lib/page-metadata"

export const metadata = pageMetadata({
  // spelled out in full: the /bd layout above sets a plain title, which ends the root's template
  title: { absolute: "Braindance: putting my brain on the internet | Martin Cam" },
  cardTitle: "Braindance: putting my brain on the internet",
  description:
    "How a Muse 2 headband, a Python BLE bridge, Redis pub/sub and a WebSocket relay put live EEG onto this site, and what went wrong along the way.",
  path: "/bd/writeup",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
