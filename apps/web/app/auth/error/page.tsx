import type { Metadata } from "next"
import { StatusPage } from "@/components/StatusPage"

export const metadata: Metadata = {
  title: "Sign-in failed",
  robots: { index: false, follow: false },
}

type Props = {
  searchParams: Promise<{ error?: string | string[] }>
}

/* Auth.js names what went wrong in the `error` query parameter; the heading is
   the HTTP status that says the same thing (410 Gone for a spent link, 401 for
   any other failed sign-in) */
const REASONS: Record<string, { code: string; title: string; text: string }> = {
  AccessDenied: {
    code: "403",
    title: "That account isn't allowed in",
    text: "C-Net only opens for accounts on its allowlist. Try a different Google account, or ask Martin to add yours.",
  },
  Configuration: {
    code: "500",
    title: "Sign-in isn't set up here",
    text: "This server is missing part of its sign-in configuration, so nobody can sign in right now.",
  },
  Verification: {
    code: "410",
    title: "That sign-in link has expired",
    text: "The link was already used or is too old. Start again from the sign-in page.",
  },
}

const FALLBACK = {
  code: "401",
  title: "Sign-in didn't go through",
  text: "Something went wrong between here and the sign-in provider. Trying again usually fixes it.",
}

export default async function AuthErrorPage({ searchParams }: Props) {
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
      {reason.text}
    </StatusPage>
  )
}
