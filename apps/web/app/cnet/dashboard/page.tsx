import { ProxmoxOverview } from "@/components/proxmox/ProxmoxOverview"
import { SonarFindingsPanel } from "@/components/SonarFindingsPanel"
import { OwnerOnly } from "../role-context"

export default function DashboardPage() {
  return (
    <div>
      <h1 className="mb-6 font-bold text-2xl text-gc-ink md:mb-8 md:text-4xl">
        Dashboard Overview
      </h1>

      <div className="mb-8">
        <ProxmoxOverview />
      </div>

      {/* Code-scanning findings name the site's weak spots, so they stay with the owner. */}
      <OwnerOnly>
        <SonarFindingsPanel />
      </OwnerOnly>
    </div>
  )
}
