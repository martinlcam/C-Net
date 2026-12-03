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
      note="Utilities"
      actions={
        <Link href="/cnet/dashboard/utilities" className={btnSoft}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Utilities
        </Link>
      }
    >
      <Studio />
      <p className="pt-10 pb-2 text-center text-gc-faint text-xs">Made by @jeanxcrj</p>
    </DashPage>
  )
}
