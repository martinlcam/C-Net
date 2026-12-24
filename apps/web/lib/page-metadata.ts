import type { Metadata } from "next"
import { SITE_NAME } from "@/lib/site"

/* app/opengraph-image.tsx: the site's card, as Next serves it */
export const SITE_CARD = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Martin Cam — VP of Engineering at Futurity",
  type: "image/png",
}

type Page = {
  /** The <title>, put through the root layout's template; pass `{ absolute }` to skip it. */
  title: Metadata["title"]
  /** The title on a shared card, without the site name. */
  cardTitle: string
  description: string
  path: string
  /**
   * Left out, the site's card. "file" for a segment with its own opengraph-image and
   * twitter-image files: Next writes their URLs, with the suffix it gives one in a route group.
   */
  image?: typeof SITE_CARD | "file"
}

/*
 * A public page's metadata with a whole card. Next replaces the root layout's `openGraph` and
 * `twitter` whole, not field by field, so a page that sets only its og:title loses the site
 * name, the type and the image, and keeps the site's twitter:title and twitter:description.
 */
export function pageMetadata({ title, cardTitle, description, path, image = SITE_CARD }: Page) {
  const images = image === "file" ? {} : { images: [image] }
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "en_CA",
      title: cardTitle,
      description,
      url: path,
      ...images,
    },
    twitter: { card: "summary_large_image", title: cardTitle, description, ...images },
  } satisfies Metadata
}
