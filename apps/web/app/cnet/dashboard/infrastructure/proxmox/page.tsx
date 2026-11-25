"use client"

import { useState } from "react"
import { StorageView } from "@/components/storage/StorageView"
import { VMsView } from "@/components/vms/VMsView"
import { DashPage, Tabs } from "../../_components/dash-page"

type Tab = "storage" | "vms"

const TABS: { id: Tab; label: string }[] = [
  { id: "storage", label: "Storage" },
  { id: "vms", label: "VMs & Containers" },
]

export default function ProxmoxPage() {
  const [tab, setTab] = useState<Tab>("storage")

  return (
    <DashPage title="Proxmox" note="Infrastructure / proxbox" flush>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <div className="px-8 pb-8">{tab === "storage" ? <StorageView /> : <VMsView />}</div>
    </DashPage>
  )
}
