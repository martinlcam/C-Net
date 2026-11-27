import type { Metadata } from "next"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { requireAuthorizedEmail } from "@/lib/authorization"
import { CnetShell } from "./cnet-shell"

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
}

export default async function CNetLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  let role: string | undefined
  try {
    const session = await requireAuthorizedEmail()
    role = session.user?.role
  } catch (_error) {
    // Same sign-in entry as the rest of C-Net (no separate Vault sign-in).
    redirect("/auth/signin?callbackUrl=/cnet/dashboard&error=Unauthorized")
  }

  // Read here, not in the browser, so a collapsed sidebar is already narrow in the first paint.
  const collapsed = (await cookies()).get("cnet-sidebar")?.value === "collapsed"

  return (
    <CnetShell role={role} defaultCollapsed={collapsed}>
      {children}
    </CnetShell>
  )
}
