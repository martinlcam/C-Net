import { pageMetadata } from "@/lib/page-metadata"

export const metadata = pageMetadata({
  title: "Braindance: a live EEG readout",
  cardTitle: "Braindance: a live EEG readout",
  description:
    "A real-time neural telemetry readout from a Muse 2 headband: live EEG traces, band power, heart rate and contact quality, streamed over WebSocket.",
  path: "/bd",
})

/** BD route shell — dark ground so portfolio layout's cream/white never bleeds through. */
export default function BdLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="min-h-screen bg-bd-bg text-bd-cream">{children}</div>
}
