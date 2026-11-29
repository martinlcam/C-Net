import { Theme } from "@radix-ui/themes"
import { SpeedInsights } from "@vercel/speed-insights/next"
import type { Metadata } from "next"
import localFont from "next/font/local"
import { preload } from "react-dom"
import { SessionProviderWrapper } from "@/components/SessionProviderWrapper"
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site"
import { Providers } from "./providers"
import "@radix-ui/themes/styles.css"
import "./globals.css"

/* the site's monospace: without it `font-mono` falls back to whatever the
   visitor's system has, which is a different width on every machine. It is the
   fontsource copy, as on the BD page: fetching from Google Fonts at build time
   fails on the box */
const mono = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2",
      weight: "500",
    },
    {
      path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2",
      weight: "600",
    },
  ],
  variable: "--font-plex-mono",
  display: "swap",
  // small captions only: three preloads would compete with the headline font
  preload: false,
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: `%s | ${SITE_NAME}` },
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

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // the headline and body font, fetched alongside the HTML instead of after the CSS
  preload("/fonts/Satoshi-Variable.woff2?v=2", {
    as: "font",
    type: "font/woff2",
    crossOrigin: "anonymous",
  })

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
