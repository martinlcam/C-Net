import { isEmailAuthorized } from "@cnet/core/access/allowlist"
import { jackboxEnabled, jackboxUrl } from "@cnet/core/jackbox/settings"
import { notFound, redirect } from "next/navigation"
import { getServerAuthSession } from "@/lib/auth"
import { SITE_URL } from "@/lib/site"
import { HandOff } from "./hand-off"

export const dynamic = "force-dynamic"

/*
 * martin.cam/jackbox/go: the main site's half of the shelf host's sign-in. The sign-in cookie
 * is host-only, so jackbox.martin.cam sends anyone without a shelf session here. Signed in on
 * martin.cam (or once they are), this page gets a one-time code from the API and posts it to
 * the shelf host, which sets its own session and opens the shelf (docs/jackbox.md).
 */
export default async function JackboxGoPage() {
  if (!jackboxEnabled()) notFound()
  const session = await getServerAuthSession()
  const email = session?.user?.email
  if (!email) redirect(`${SITE_URL}/auth/signin?callbackUrl=/jackbox/go`)
  if (!isEmailAuthorized(email)) {
    redirect(`${SITE_URL}/auth/signin?callbackUrl=/jackbox/go&error=Unauthorized`)
  }
  // /svc on the shelf's own host: CT 110's Caddy (and jackbox:dev's front door) send /svc to the
  // API on every host, and the cookie it sets must be the shelf host's.
  const claimUrl = new URL("/svc/jackbox/claim", jackboxUrl()).toString()
  return <HandOff claimUrl={claimUrl} signIn={`${SITE_URL}/auth/signin?callbackUrl=/jackbox/go`} />
}
