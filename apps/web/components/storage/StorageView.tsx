"use client"

import type { BayInfo, PoolStatus } from "@cnet/engine"
import { useQuery } from "@tanstack/react-query"
import { TriangleAlert } from "lucide-react"
import { useState } from "react"
import { ErrorNote, Loading } from "@/app/cnet/dashboard/_components/dash-page"
import { useIsOwner } from "@/app/cnet/role-context"
import { Backplane } from "./Backplane"
import { DriveDetail } from "./DriveDetail"
import { PoolCard } from "./PoolCard"
import { type BayLive, useBayLive } from "./use-bay-live"

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { credentials: "include" })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.message || body.error || `Request failed (${res.status})`)
  }
  const data = await res.json()
  return data.data
}

/** Banner-only alerting (Phase 1): summarize any pool/drive faults at the top. */
function faultMessages(bays: BayInfo[], pools: PoolStatus[], live: BayLive): string[] {
  const msgs: string[] = []
  for (const p of pools) {
    if (p.state !== "ONLINE") msgs.push(`Pool ${p.name} is ${p.state}`)
    if (p.scan.inProgress && p.scan.kind === "resilver") {
      const done = p.scan.percent === undefined ? "" : ` (${p.scan.percent.toFixed(0)}%)`
      msgs.push(`${p.name} resilvering${done}`)
    }
  }
  for (const b of bays) {
    const attached = b.serial ? live.bySerial.has(b.serial) : false
    if (b.retired && attached) {
      msgs.push(`Bay ${b.bayIndex} (${b.serial}) is retired but attached to the host again`)
    } else if (b.retired) {
      msgs.push(`Bay ${b.bayIndex} (${b.serial}) powered down on purpose`)
    }
    if (b.offline) msgs.push(`Bay ${b.bayIndex} (${b.serial}) seated but offline - reseat`)
    if (b.smartHealth === "FAILED") msgs.push(`Bay ${b.bayIndex} (${b.serial}) SMART FAILED`)
  }
  return msgs
}

/** "20 seconds ago", for a reading that could not be refreshed. */
function ago(at: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000))
  if (seconds < 90) return `${seconds} seconds ago`
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes ago`
  return `${Math.round(seconds / 3600)} hours ago`
}

export function StorageView() {
  const [selected, setSelected] = useState<BayInfo | null>(null)
  const isOwner = useIsOwner()
  const live = useBayLive()

  const baysQuery = useQuery({
    queryKey: ["storage", "bays"],
    queryFn: () => fetchJson<BayInfo[]>("/proxmox/storage/bays"),
    refetchInterval: 10000,
  })
  const poolsQuery = useQuery({
    queryKey: ["storage", "pools"],
    queryFn: () => fetchJson<PoolStatus[]>("/proxmox/storage/pools"),
    refetchInterval: 10000,
  })

  if (baysQuery.isLoading || poolsQuery.isLoading) return <Loading label="Reading the pools" />

  // A failed refresh keeps the last good reading, and one half failing leaves the other up.
  const bays = baysQuery.data ?? []
  const pools = poolsQuery.data ?? []
  const faults = faultMessages(bays, pools, live)
  const problems = [
    { what: "the bays", query: baysQuery },
    { what: "the pools", query: poolsQuery },
  ].filter(({ query }) => query.error)

  return (
    <div className="space-y-3 pb-6">
      {isOwner ? null : (
        <p className="text-gc-faint text-sm">
          View only. Scrubbing, spinning down and changing drives are left to the owner.
        </p>
      )}

      {problems.map(({ what, query }) => (
        <ErrorNote key={what}>
          Could not read {what}: {query.error instanceof Error ? query.error.message : "unknown"}
          {query.data ? `. Showing the reading from ${ago(query.dataUpdatedAt)}.` : ""}
        </ErrorNote>
      ))}

      {faults.length > 0 ? (
        <div className="flex gap-3 rounded-lg bg-amber-50 px-4 py-3 text-amber-900 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <ul className="space-y-0.5">
            {faults.map((fault) => (
              <li key={fault}>{fault}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {pools.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {pools.map((p) => (
            <PoolCard key={p.name} pool={p} />
          ))}
        </div>
      ) : null}

      {baysQuery.data ? (
        <Backplane
          bays={bays}
          pools={pools}
          live={live}
          selectedBay={selected?.bayIndex}
          onSelect={(b) => setSelected(b)}
        />
      ) : null}

      {selected ? (
        <DriveDetail
          bay={selected}
          live={selected.serial ? live.bySerial.get(selected.serial) : undefined}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </div>
  )
}
