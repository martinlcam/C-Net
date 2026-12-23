import type { Metadata, Viewport } from "next"

export const metadata: Metadata = {
  title: "Jackbox",
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

// font-satoshi is explicit because the root Radix <Theme> overrides the body font family.
export default function JackboxLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="min-h-dvh bg-gc-page font-satoshi text-gc-ink">{children}</div>
}
