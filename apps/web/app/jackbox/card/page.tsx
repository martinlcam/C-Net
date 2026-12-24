import type { Metadata } from "next"
import {
  JACKBOX_CARD_DESCRIPTION,
  JACKBOX_CARD_TITLE,
  jackboxCardMetadata,
} from "@/lib/jackbox-card"
import { SITE_URL } from "@/lib/site"

export const metadata: Metadata = { ...jackboxCardMetadata(), title: JACKBOX_CARD_TITLE }

/*
 * What a link-preview bot gets at jackbox.martin.cam instead of the hand-off redirect
 * (proxy.ts): the shelf's card and nothing else. Static, built once, the same for everyone; it
 * reads no cookie, session, shelf or API, so it can be public. Some bots heed robots.txt, which
 * keeps them off /auth/, where the redirect would land them.
 */
export default function JackboxCardPage() {
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="mb-3 font-bold text-2xl">{JACKBOX_CARD_TITLE}</h1>
      <p className="mb-6 text-gc-ink-soft">{JACKBOX_CARD_DESCRIPTION}</p>
      <a className="underline" href={`${SITE_URL}/jackbox/go`}>
        Sign in
      </a>
    </main>
  )
}
