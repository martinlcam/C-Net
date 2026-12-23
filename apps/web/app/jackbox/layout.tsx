import type { Metadata, Viewport } from "next"
import localFont from "next/font/local"

export const metadata: Metadata = {
  title: "Jackbox",
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

/* the bold condensed face on the box spines; a local fontsource copy, as layout.tsx explains */
const spine = localFont({
  src: "../../node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2",
  variable: "--font-spine",
  display: "swap",
})

// font-satoshi is explicit because the root Radix <Theme> overrides the body font family.
export default function JackboxLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={`${spine.variable} min-h-dvh bg-gc-page font-satoshi text-gc-ink`}>
      {children}
    </div>
  )
}
