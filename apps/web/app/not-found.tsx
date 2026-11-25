import type { Metadata } from "next"
import { StatusPage } from "@/components/StatusPage"

export const metadata: Metadata = { title: "Page not found" }

export default function NotFound() {
  return (
    <StatusPage
      code="404"
      title="Nothing lives here"
      primary={{ label: "Back to martin.cam", href: "/" }}
      secondary={{ label: "Open the dashboard", href: "/cnet/dashboard" }}
    >
      The page you asked for doesn't exist, or it moved. The address may have a typo.
    </StatusPage>
  )
}
