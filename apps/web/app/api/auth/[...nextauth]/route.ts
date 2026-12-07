import type { NextRequest } from "next/server"
import { handlers } from "@/lib/auth.config"
import { safeCallbackUrl } from "@/lib/auth-messages"
import { RAW_MODE } from "@/lib/raw-mode"
import { TURNSTILE_FIELD, turnstileKeys, verifyTurnstile } from "@/lib/turnstile"

export const GET = handlers.GET

const field = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === "string" ? value : null
}

/*
 * Starting a sign-in (POST /api/auth/signin/<provider>) needs a Turnstile token from the
 * sign-in page. next-auth's client follows the `url` in the JSON it gets back, so a refusal
 * answers in that shape and lands the visitor back on the page with a reason.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const keys = RAW_MODE ? null : turnstileKeys()
  if (!keys || !request.nextUrl.pathname.includes("/signin/")) return handlers.POST(request)

  const form = await request.clone().formData()
  const human = await verifyTurnstile(
    keys.secret,
    field(form, TURNSTILE_FIELD),
    request.headers.get("cf-connecting-ip")
  )
  if (human) return handlers.POST(request)

  const back = new URLSearchParams({
    error: "HumanCheck",
    callbackUrl: safeCallbackUrl(field(form, "callbackUrl")),
  })
  return Response.json({ url: `/auth/signin?${back}` })
}
