import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { requireAuthorizedEmail } from "@/lib/authorization"
import { DashPage } from "../../_components/dash-page"
import { Studio } from "./_components/studio"
import { btnSoft } from "./_components/styles"

export default async function LowPolyPetsPage() {
  await requireAuthorizedEmail()
  return (
    <DashPage
      title="Low Poly Pets"
      note="Utilities · made by @jeanxcrj"
      actions={
        <Link href="/cnet/dashboard/utilities" className={btnSoft}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Utilities
        </Link>
      }
    >
      <Studio />
    </DashPage>
  )
}
