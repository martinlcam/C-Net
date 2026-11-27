import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Braindance: a live EEG readout",
  description:
    "A real-time neural telemetry readout from a Muse 2 headband: live EEG traces, band power, heart rate and contact quality, streamed over WebSocket.",
  alternates: { canonical: "/bd" },
  openGraph: { title: "Braindance: a live EEG readout", url: "/bd" },
}

/** BD route shell — dark ground so portfolio layout's cream/white never bleeds through. */
export default function BdLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="min-h-screen bg-bd-bg text-bd-cream">{children}</div>
}
