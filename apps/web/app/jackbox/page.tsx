import { isEmailAuthorized, isSuperuser } from "@cnet/core/access/allowlist"
import { cookieValues } from "@cnet/core/access/session-cookie"
import { JACKBOX_PACKS } from "@cnet/core/jackbox/packs"
import { SHELF_COOKIE, verifyShelfToken } from "@cnet/core/jackbox/seat"
import {
  isJackboxHost,
  jackboxEnabled,
  jackboxSeatExchangeUrl,
  jackboxStreamUrl,
  jackboxUrl,
} from "@cnet/core/jackbox/settings"
import { headers } from "next/headers"
import { notFound, redirect } from "next/navigation"
import { SITE_URL } from "@/lib/site"
import { Shelf } from "./shelf"

export const dynamic = "force-dynamic"

/*
 * The Jackbox shelf, served at jackbox.martin.cam (proxy.ts rewrites that host here). Anyone on
 * the allowlist sees it and may start a pack; the stream itself is framed from the stream host.
 *
 * This host never sees the main sign-in cookie. It is signed in by its own shelf session, which
 * martin.cam/jackbox/go hands over (docs/jackbox.md). The page only reads who it is for; the API
 * checks it, the allowlist and revocations again on every call.
 */
export default async function JackboxPage() {
  if (!jackboxEnabled()) notFound()
  const requestHeaders = await headers()
  if (!isJackboxHost(requestHeaders.get("host"))) redirect(jackboxUrl())
  // As the API and the stream authz do: a cookie sent twice is refused, so the page never shows
  // one account while the API answers for none.
  const values = cookieValues(requestHeaders.get("cookie"), SHELF_COOKIE).filter(Boolean)
  if (values.length > 1) return <TwoCookies />

  const secret = process.env.JACKBOX_SEAT_SECRET?.trim() ?? ""
  const shelf = verifyShelfToken(secret, values[0], "shelf", Date.now())
  if (!shelf) redirect(`${SITE_URL}/jackbox/go`)
  if (!isEmailAuthorized(shelf.email)) {
    redirect(`${SITE_URL}/auth/signin?callbackUrl=/jackbox/go&error=Unauthorized`)
  }

  return (
    <Shelf
      catalogue={[...JACKBOX_PACKS]}
      streamUrl={jackboxStreamUrl()}
      seatUrl={jackboxSeatExchangeUrl()}
      superuser={isSuperuser(shelf.email)}
      you={shelf.name}
    />
  )
}

/* Not a redirect to sign-in: signing in again would not remove the planted cookie. */
function TwoCookies() {
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="mb-3 font-bold text-2xl">Two sign-ins at once</h1>
      <p className="text-gc-ink-soft">
        Your browser sent two Jackbox sign-in cookies, so this page cannot tell which one is yours.
        Clear the cookies for jackbox.martin.cam in your browser, then open it again.
      </p>
    </main>
  )
}
