import type { Metadata } from "next"
import { SignInForm } from "./SignInForm"

export const metadata: Metadata = {
  title: "Sign in to C-Net",
  robots: { index: false, follow: false },
}

const DASHBOARD = "/cnet/dashboard"

type Props = {
  searchParams: Promise<{ callbackUrl?: string | string[]; error?: string | string[] }>
}

/* only ever send people back to a path on this site, never to another origin */
function safeCallback(value: string | string[] | undefined) {
  const path = Array.isArray(value) ? value[0] : value
  return path?.startsWith("/") && !path.startsWith("//") && !path.includes("\\") ? path : DASHBOARD
}

export default async function SignInPage({ searchParams }: Props) {
  const { callbackUrl, error } = await searchParams

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gc-page px-6 py-12">
      <h1 className="sr-only">Sign in to C-Net</h1>
      <SignInForm callbackUrl={safeCallback(callbackUrl)} turnedAway={error !== undefined} />
    </main>
  )
}
