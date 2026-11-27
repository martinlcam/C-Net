import type { Metadata } from "next"
import { StatusPage } from "@/components/StatusPage"

export const metadata: Metadata = {
  title: "Repository is private",
  robots: { index: false },
}

/* Where the portfolio's GitHub link lands while the repository is private. */
export default function RepoPrivate() {
  return (
    <StatusPage
      code="403"
      title="Repo is temporarily private"
      primary={{ label: "Back to martin.cam", href: "/" }}
      secondary={{ label: "See how it is deployed", href: "/deployment" }}
    >
      The C-Net source is not public right now, so there is nothing to open on GitHub. It will be
      back.
    </StatusPage>
  )
}
