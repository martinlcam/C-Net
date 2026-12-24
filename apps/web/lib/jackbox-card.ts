import { jackboxUrl } from "@cnet/core/jackbox/settings"
import type { Metadata } from "next"
import { SITE_URL } from "@/lib/site"

export const JACKBOX_CARD_TITLE = "The Jackbox shelf"
export const JACKBOX_CARD_DESCRIPTION =
  "A private game-night cabinet for friends: party games streamed straight to your browser. Sign-in required."
export const JACKBOX_SITE_NAME = "Martin Cam · Game night"

/* app/jackbox/opengraph-image.tsx, always on martin.cam: the shelf host signs everything else in */
export const JACKBOX_CARD_IMAGE = {
  url: `${SITE_URL}/jackbox/opengraph-image`,
  width: 1200,
  height: 630,
  alt: "A white cube bookshelf of brightly coloured big-box games",
  type: "image/png",
}

/** The path the shelf host's hand-off signs in for; its sign-in page shows the shelf's card. */
export const JACKBOX_HANDOFF_PATH = "/jackbox/go"

/*
 * What a link to jackbox.martin.cam unfurls as. Static: nothing in it comes from the shelf, the
 * session or the API, so it is safe on the signed-out pages a crawler ends on (the sign-in page
 * for the hand-off, and /jackbox/card on the shelf host).
 */
export function jackboxCardMetadata(): Metadata {
  return {
    description: JACKBOX_CARD_DESCRIPTION,
    alternates: { canonical: jackboxUrl() },
    openGraph: {
      type: "website",
      siteName: JACKBOX_SITE_NAME,
      locale: "en_CA",
      title: JACKBOX_CARD_TITLE,
      description: JACKBOX_CARD_DESCRIPTION,
      url: jackboxUrl(),
      images: [JACKBOX_CARD_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: JACKBOX_CARD_TITLE,
      description: JACKBOX_CARD_DESCRIPTION,
      images: [JACKBOX_CARD_IMAGE],
    },
    robots: { index: false, follow: false },
  }
}
