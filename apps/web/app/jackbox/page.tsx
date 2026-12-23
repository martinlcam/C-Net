import { isEmailAuthorized, isSuperuser } from "@cnet/core/access/allowlist"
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
  if (!isJackboxHost((await headers()).get("host"))) redirect(jackboxUrl())

  const session = await getServerAuthSession()
  const email = session?.user?.email
  if (!email || !isEmailAuthorized(email)) {
    redirect(`${SITE_URL}/auth/signin?callbackUrl=/jackbox/go&error=Unauthorized`)
  }

  return (
    <Shelf
      catalogue={[...JACKBOX_PACKS]}
      streamUrl={jackboxStreamUrl()}
      viewerName={session?.user?.name?.split(" ")[0] ?? null}
      superuser={isSuperuser(email)}
    />
  )
}
