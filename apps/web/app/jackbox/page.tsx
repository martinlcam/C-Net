import { isEmailAuthorized, isSuperuser } from "@cnet/core/access/allowlist"
import { readSessionCookie } from "@cnet/core/access/session-cookie"
import { JACKBOX_PACKS } from "@cnet/core/jackbox/packs"
import {
  isJackboxHost,
  jackboxEnabled,
  jackboxStreamUrl,
  jackboxUrl,
} from "@cnet/core/jackbox/settings"
import { headers } from "next/headers"
import { notFound, redirect } from "next/navigation"
import { getServerAuthSession } from "@/lib/auth"
import { SITE_URL } from "@/lib/site"
import { Shelf } from "./shelf"

export const dynamic = "force-dynamic"

/*
 * The Jackbox shelf, served at jackbox.martin.cam (proxy.ts rewrites that host here). Anyone on
 * the allowlist sees it and may start a pack; the stream itself is framed from the stream host.
 */
export default async function JackboxPage() {
  if (!jackboxEnabled()) notFound()
  const requestHeaders = await headers()
  if (!isJackboxHost(requestHeaders.get("host"))) redirect(jackboxUrl())
  // As the API and the stream authz do: a session cookie sent twice (one planted from a sibling
  // host) is refused, so the page never shows one account while the API answers for none.
  if (readSessionCookie(requestHeaders.get("cookie")).kind === "duplicate") return <TwoCookies />

  const session = await getServerAuthSession()
  const email = session?.user?.email
  if (!email || !isEmailAuthorized(email)) {
    redirect(`${SITE_URL}/auth/signin?callbackUrl=/jackbox/go&error=Unauthorized`)
  }

  return (
    <Shelf
      catalogue={[...JACKBOX_PACKS]}
      streamUrl={jackboxStreamUrl()}
      superuser={isSuperuser(email)}
    />
  )
}

/* Not a redirect to sign-in: signing in again would not remove the planted cookie. */
function TwoCookies() {
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="mb-3 font-bold text-2xl">Two sign-ins at once</h1>
      <p className="text-gc-ink-soft">
        Your browser sent two martin.cam sign-in cookies, so this page cannot tell which one is
        yours. Clear the cookies for martin.cam in your browser, then sign in again.
      </p>
    </main>
  )
}
