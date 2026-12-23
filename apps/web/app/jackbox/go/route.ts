import { jackboxEnabled, jackboxUrl } from "@cnet/core/jackbox/settings"

/*
 * Where sign-in sends someone who came from the shelf: callbackUrl stays a path on martin.cam
 * (safeCallbackUrl takes nothing else), and this path sends them on to the jackbox host with a
 * 303. Its target is fixed by JACKBOX_URL and takes no parameter, so it redirects nowhere else.
 */
export const dynamic = "force-dynamic"

export function GET(): Response {
  if (!jackboxEnabled()) return new Response("Not found", { status: 404 })
  return new Response(null, {
    status: 303,
    headers: { Location: jackboxUrl(), "Cache-Control": "no-store" },
  })
}
