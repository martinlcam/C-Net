import type { Metadata } from "next"
import { safeCallbackUrl, signInErrorMessage } from "@/lib/auth-messages"
import { RAW_MODE } from "@/lib/raw-mode"
import { turnstileKeys } from "@/lib/turnstile"
import { SignInForm } from "./SignInForm"

export const metadata: Metadata = {
  title: "Sign in to C-Net",
  robots: { index: false, follow: false },
}

type Props = {
  searchParams: Promise<{ callbackUrl?: string | string[]; error?: string | string[] }>
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)

/*
 * The one place to sign in. next-auth sends people here, and so does the
 * dashboard when it turns away a signed-out visitor; the reason it gives
 * (`error`) is said in plain words above the Google button, and `callbackUrl`
 * is where they go once signed in.
 */
export default async function SignInPage({ searchParams }: Readonly<Props>) {
  const { callbackUrl, error } = await searchParams

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gc-page px-6 py-12">
      <h1 className="sr-only">Sign in to C-Net</h1>
      <SignInForm
        callbackUrl={safeCallbackUrl(first(callbackUrl))}
        reason={signInErrorMessage(first(error))}
        turnstileSiteKey={RAW_MODE ? null : (turnstileKeys()?.siteKey ?? null)}
      />
    </main>
  )
}
