import { Theme } from "@radix-ui/themes"
import { SpeedInsights } from "@vercel/speed-insights/next"
import type { Metadata } from "next"
import { IBM_Plex_Mono } from "next/font/google"
import { SessionProviderWrapper } from "@/components/SessionProviderWrapper"
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site"
import { Providers } from "./providers"
import "@radix-ui/themes/styles.css"
import "./globals.css"

/* the site's monospace: without it `font-mono` falls back to whatever the
   visitor's system has, which is a different width on every machine. next/font
   downloads it at build time and serves it from this site, not from Google */
const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
    locale: "en_CA",
  },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={mono.variable}>
      <body>
        <Theme accentColor="iris" grayColor="slate" radius="medium">
          <SessionProviderWrapper>
            <Providers>{children}</Providers>
          </SessionProviderWrapper>
          <SpeedInsights />
        </Theme>
      </body>
    </html>
  )
}
