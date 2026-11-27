import type { Metadata } from "next"
import { StatusPage } from "@/components/StatusPage"
import { signInErrorMessage } from "@/lib/auth-messages"

export const metadata: Metadata = {
  title: "Sign-in failed",
  robots: { index: false, follow: false },
}

type Props = {
  searchParams: Promise<{ error?: string | string[] }>
}

/* Auth.js names what went wrong in the `error` query parameter; the heading is
   the HTTP status that says the same thing (410 Gone for a spent link, 401 for
   any other failed sign-in). The explanation under it is the shared wording in
   lib/auth-messages, so the sign-in page and this one never disagree */
const REASONS: Record<string, { code: string; title: string }> = {
  AccessDenied: { code: "403", title: "That account isn't allowed in" },
  Configuration: { code: "500", title: "Sign-in isn't set up here" },
  Verification: { code: "410", title: "That sign-in link has expired" },
}

const FALLBACK = { code: "401", title: "Sign-in didn't go through" }

export default async function AuthErrorPage({ searchParams }: Readonly<Props>) {
  const { error } = await searchParams
  const name = Array.isArray(error) ? error[0] : error
  const reason = (name && REASONS[name]) || FALLBACK

  return (
    <StatusPage
      code={reason.code}
      title={reason.title}
      primary={{ label: "Try again", href: "/auth/signin" }}
      secondary={{ label: "Back to martin.cam", href: "/" }}
    >
      {signInErrorMessage(name ?? "Default")}
    </StatusPage>
  )
}
