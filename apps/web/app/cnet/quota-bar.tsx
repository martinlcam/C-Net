"use client"

import { useQuery } from "@tanstack/react-query"
import { caption } from "./dashboard/_components/dash-page"
import { formatBytes } from "./dashboard/_components/format"

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"

type VaultMe = { quotaBytes: number | null; usageBytes: number }

async function fetchVaultMe(): Promise<VaultMe> {
  const res = await fetch(`${API_BASE}/vault/me`, { credentials: "include" })
  if (!res.ok) throw new Error("Failed to load quota")
  return res.json() as Promise<VaultMe>
}

export function QuotaBar() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["vault", "me"],
    queryFn: fetchVaultMe,
    refetchInterval: 60_000,
  })

  if (isLoading || isError || !data || data.quotaBytes === null) return null

  const pct = Math.min(100, Math.round((data.usageBytes / data.quotaBytes) * 100))
  const barColor = pct >= 90 ? "bg-accent-red-60" : pct >= 75 ? "bg-gc-violet" : "bg-gc-blue"

  return (
    <div className="mx-3 mb-2 rounded-lg bg-gc-paper px-4 py-3.5">
      <div className="flex items-baseline justify-between">
        <span className={caption}>Vault</span>
        <span className="font-mono text-gc-ink text-xs tabular-nums">{pct}%</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gc-surface-hover">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ease-snap ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-2 text-gc-faint text-xs">
        {formatBytes(data.usageBytes)} of {formatBytes(data.quotaBytes)}
      </p>
    </div>
  )
}
