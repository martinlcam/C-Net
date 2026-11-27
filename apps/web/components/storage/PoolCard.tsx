"use client"

import type { DiskSmart, PoolStatus } from "@cnet/engine"
import { useMutation, useQuery } from "@tanstack/react-query"
import { Activity, Power, RefreshCw } from "lucide-react"
import { useState } from "react"
import { caption } from "@/app/cnet/dashboard/_components/dash-page"
import { Spinner } from "@/components/Spinner"
import { storageAction } from "./storage-actions"
import { btn, Chip, Meter, type Tone } from "./ui"

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"

const tb = (bytes: number) => (bytes / 1e12).toFixed(2)

const STATE_TONE: Record<string, Tone> = {
  ONLINE: "ok",
  DEGRADED: "warn",
  OFFLINE: "warn",
  FAULTED: "fault",
}

type PoolSmartRow = DiskSmart | { serial: string; error: string }

function Figure({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <div>
      <dt className={caption}>{label}</dt>
      <dd className="mt-1 font-mono text-gc-ink text-sm">{children}</dd>
    </div>
  )
}

export function PoolCard({ pool }: Readonly<{ pool: PoolStatus }>) {
  // An exported pool reports no size at all; show a dash, not a row of zeros.
  const sized = pool.sizeBytes > 0
  const usedPct = sized ? (pool.allocBytes / pool.sizeBytes) * 100 : 0
  const scan = pool.scan
  const healthy = !pool.errors || pool.errors === "No known data errors"

  const [msg, setMsg] = useState<string | null>(null)
  const [confirmSpin, setConfirmSpin] = useState(false)
  const [smartOpen, setSmartOpen] = useState(false)

  const scrubMut = useMutation({
    mutationFn: () => storageAction("zpool", { action: "scrub", pool: pool.name }),
    onSuccess: (r) => setMsg(r.output ?? "scrub started"),
    onError: (e) => setMsg(e instanceof Error ? e.message : "failed"),
  })
  const spindownMut = useMutation({
    mutationFn: () => storageAction("spindown", { pool: pool.name }),
    onSuccess: (r) => {
      setMsg(r.output ?? "spun down")
      setConfirmSpin(false)
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : "failed"),
  })
  const smartQuery = useQuery({
    queryKey: ["storage", "poolsmart", pool.name],
    queryFn: (): Promise<PoolSmartRow[]> =>
      fetch(`${API_BASE}/proxmox/storage/pools/${pool.name}/smart`, { credentials: "include" })
        .then((r) => r.json())
        .then((d) => d.data),
    enabled: smartOpen,
  })

  return (
    <section className="flex min-w-0 flex-col rounded-lg bg-gc-surface p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold text-gc-ink text-lg leading-none tracking-tight">
            {pool.name}
          </h3>
          <p className={`${caption} mt-2`}>
            {pool.raid} · {pool.vdevs.length} drives
          </p>
        </div>
        <Chip tone={STATE_TONE[pool.state] ?? "idle"}>{pool.state}</Chip>
      </div>

      <div className="mt-6 mb-2 flex items-end justify-between gap-3">
        <p className="font-semibold text-4xl text-gc-ink tabular-nums leading-none tracking-tight">
          {sized ? usedPct.toFixed(1) : "—"}
          {sized ? <span className="ml-0.5 font-normal text-gc-faint text-xl">%</span> : null}
        </p>
        {sized ? (
          <p className="font-mono text-gc-faint text-sm">
            <span className="text-gc-ink">{tb(pool.allocBytes)}</span> / {tb(pool.sizeBytes)} TB
          </p>
        ) : null}
      </div>
      <Meter percent={usedPct} tone={usedPct > 90 ? "fault" : "ok"} />

      <dl className="mt-4 grid grid-cols-3 gap-3">
        <Figure label="Free">{sized ? `${tb(pool.freeBytes)} TB` : "—"}</Figure>
        <Figure label="Frag">{sized ? `${pool.fragPercent}%` : "—"}</Figure>
        <Figure label="Drives">
          <span className="flex h-5 items-center gap-1">
            {pool.vdevs.map((drive) => (
              <span
                key={drive.serial}
                title={`${drive.serial}: ${drive.state}`}
                className={`h-3 w-1.5 rounded-full ${
                  drive.state === "ONLINE" ? "bg-accent-green-60" : "bg-amber-500"
                }`}
              />
            ))}
          </span>
        </Figure>
      </dl>

      {scan.inProgress ? (
        <div className="mt-4">
          <div className="mb-2 flex justify-between text-secondary-blue-80 text-sm">
            <span className="capitalize">{scan.kind} in progress</span>
            {scan.percent !== undefined ? (
              <span className="font-mono">{scan.percent.toFixed(1)}%</span>
            ) : null}
          </div>
          <Meter percent={scan.percent ?? 100} tone="info" busy />
        </div>
      ) : (
        <p className="mt-4 text-gc-faint text-sm">{scan.raw || "No recent scrub or resilver"}</p>
      )}

      {healthy ? null : <p className="mt-2 text-accent-red-80 text-sm">{pool.errors}</p>}

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
        <button
          type="button"
          disabled={scan.inProgress || scrubMut.isPending}
          onClick={() => scrubMut.mutate()}
          className={btn}
        >
          <RefreshCw className="size-4 text-gc-faint" aria-hidden="true" />
          {scrubMut.isPending ? "Starting…" : "Scrub"}
        </button>

        <button
          type="button"
          aria-expanded={smartOpen}
          onClick={() => setSmartOpen((s) => !s)}
          className={btn}
        >
          <Activity className="size-4 text-gc-faint" aria-hidden="true" />
          {smartOpen ? "Hide SMART" : "SMART"}
        </button>

        {confirmSpin ? (
          <>
            <button
              type="button"
              disabled={spindownMut.isPending}
              onClick={() => spindownMut.mutate()}
              className={`${btn} bg-amber-100 text-amber-900 hover:bg-amber-200`}
            >
              {spindownMut.isPending ? "Spinning down…" : `Confirm spin down ${pool.name}`}
            </button>
            <button
              type="button"
              onClick={() => setConfirmSpin(false)}
              className="px-1 text-gc-faint text-sm hover:text-gc-ink"
            >
              Cancel
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirmSpin(true)} className={btn}>
            <Power className="size-4 text-gc-faint" aria-hidden="true" />
            Spin down
          </button>
        )}
      </div>

      {msg ? <p className="mt-3 text-gc-faint text-sm">{msg}</p> : null}

      {smartOpen ? (
        <div className="mt-4 overflow-x-auto rounded-lg bg-gc-paper p-3">
          {smartQuery.isLoading ? (
            <p className="flex items-center gap-2 text-gc-faint text-sm">
              <Spinner name="scanning" size={18} className="text-gc-ink" />
              Reading SMART
            </p>
          ) : smartQuery.error ? (
            <p className="text-accent-red-80 text-sm">Failed to load SMART</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className={caption}>
                <tr>
                  <th className="pr-3 pb-2 font-normal">Serial</th>
                  <th className="pr-3 pb-2 font-normal">Health</th>
                  <th className="pr-3 pb-2 font-normal">Temp</th>
                  <th className="pr-3 pb-2 font-normal">Power-on</th>
                  <th className="pr-3 pb-2 font-normal">Pending</th>
                  <th className="pb-2 font-normal">Realloc</th>
                </tr>
              </thead>
              <tbody className="font-mono text-gc-ink">
                {(smartQuery.data ?? []).map((row) =>
                  "error" in row ? (
                    <tr key={row.serial}>
                      <td className="py-1 pr-3">{row.serial}</td>
                      <td className="text-accent-red-80" colSpan={5}>
                        {row.error}
                      </td>
                    </tr>
                  ) : (
                    <tr key={row.serial}>
                      <td className="py-1 pr-3">{row.serial}</td>
                      <td
                        className={`pr-3 ${
                          row.health === "PASSED" ? "text-accent-green-80" : "text-accent-red-80"
                        }`}
                      >
                        {row.health}
                      </td>
                      <td className="pr-3">{row.temperatureC ? `${row.temperatureC}°C` : "—"}</td>
                      <td className="pr-3">{row.powerOnHours ? `${row.powerOnHours}h` : "—"}</td>
                      <td
                        className={`pr-3 ${(row.pendingSectors ?? 0) > 0 ? "text-amber-700" : ""}`}
                      >
                        {row.pendingSectors ?? 0}
                      </td>
                      <td className={(row.reallocatedSectors ?? 0) > 0 ? "text-amber-700" : ""}>
                        {row.reallocatedSectors ?? 0}
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          )}
        </div>
      ) : null}
    </section>
  )
}
