import { Theme } from "@radix-ui/themes"
import { SpeedInsights } from "@vercel/speed-insights/next"
import type { Metadata } from "next"
import { SessionProviderWrapper } from "@/components/SessionProviderWrapper"
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site"
import { Providers } from "./providers"
import "@radix-ui/themes/styles.css"
import "./globals.css"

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
    <html lang="en">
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
