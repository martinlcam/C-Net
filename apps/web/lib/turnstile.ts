// Cloudflare Turnstile, the "let us know you're human" box on the sign-in page. Both keys
// come from the widget in the Cloudflare dashboard; with either unset the box is not shown
// and nothing is checked, which is how local dev and raw mode run.

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"

/** The form field the sign-in page sends the widget's token in. */
export const TURNSTILE_FIELD = "turnstileToken"

type Keys = { siteKey: string; secret: string }

export function turnstileKeys(): Keys | null {
  const siteKey = process.env.TURNSTILE_SITE_KEY
  const secret = process.env.TURNSTILE_SECRET_KEY
  return siteKey && secret ? { siteKey, secret } : null
}

/** Asks Cloudflare whether a token the widget handed out is real, unused and unexpired. */
export async function verifyTurnstile(
  secret: string,
  token: string | null,
  ip: string | null
): Promise<boolean> {
  if (!token) return false

  const body = new URLSearchParams({ secret, response: token })
  if (ip) body.set("remoteip", ip)

  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(5000) })
    const result = (await res.json()) as { success?: boolean; "error-codes"?: string[] }
    if (!result.success) console.warn("Turnstile refused a sign-in:", result["error-codes"])
    return result.success === true
  } catch (error) {
    // Cloudflare unreachable: refuse, since a check that passes when it cannot run is no check
    console.error("Turnstile verification failed:", error)
    return false
  }
}
