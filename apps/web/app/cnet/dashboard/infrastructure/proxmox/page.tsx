"use client"

import { StorageView } from "@/components/storage/StorageView"
import { DashPage } from "../../_components/dash-page"

export default function StoragePage() {
  return (
    <DashPage title="Storage" note="Pools and drives">
      <StorageView />
    </DashPage>
  )
}
