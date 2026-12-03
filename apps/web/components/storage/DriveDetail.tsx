"use client"

import type { BayInfo, BayLiveState, DiskSmart } from "@cnet/engine"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Lightbulb, Power, X } from "lucide-react"
import { useState } from "react"
import { caption } from "@/app/cnet/dashboard/_components/dash-page"
import { useIsOwner } from "@/app/cnet/role-context"
import { Spinner } from "@/components/Spinner"
import { type ActionResult, storageAction } from "./storage-actions"
import { btn, field } from "./ui"

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"

async function fetchSmart(serial: string): Promise<DiskSmart> {
  const res = await fetch(`${API_BASE}/proxmox/storage/disks/${serial}/smart`, {
    credentials: "include",
  })
  if (!res.ok) throw new Error("Failed to fetch SMART")
  return (await res.json()).data
}

function Stat({
  label,
  value,
  warn,
}: Readonly<{
  label: string
  value: string | number | undefined
  warn?: boolean
}>) {
  return (
    <div className="rounded-lg bg-gc-paper px-3 py-2.5">
      <dt className={caption}>{label}</dt>
      <dd className={`mt-1 font-mono text-base ${warn ? "text-amber-700" : "text-gc-ink"}`}>
        {value ?? "—"}
      </dd>
    </div>
  )
}

export function DriveDetail({
  bay,
  live,
  onClose,
}: Readonly<{
  bay: BayInfo
  live?: BayLiveState
  onClose: () => void
}>) {
  // Everyone may look at a drive; only the owner gets the buttons that act on it.
  const isOwner = useIsOwner()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const queryClient = useQueryClient()
  const onDone = (r: ActionResult) => {
    setMsg({ ok: true, text: r.output ?? "done" })
    void queryClient.invalidateQueries({ queryKey: ["storage"] })
  }
  const onErr = (e: unknown) =>
    setMsg({ ok: false, text: e instanceof Error ? e.message : "failed" })

  const locating = live?.locate ?? false
  const locateMut = useMutation({
    mutationFn: () => storageAction("locate", { serial: bay.serial, on: !locating }),
    onSuccess: onDone,
    onError: onErr,
  })
  const spindownMut = useMutation({
    mutationFn: () => storageAction("spindown", { serial: bay.serial }),
    onSuccess: onDone,
    onError: onErr,
  })

  const [showDanger, setShowDanger] = useState(false)

  return (
    <section className="rounded-lg bg-gc-surface p-4 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-gc-ink text-lg leading-none tracking-tight">
            Bay {bay.bayIndex}
            <span className="ml-2 font-mono font-normal text-base text-gc-faint">
              {bay.serial ?? "empty"}
            </span>
          </h3>
          <p className={`${caption} mt-2`}>
            {bay.model ?? "—"} · {bay.controller}
            {bay.pool ? ` · ${bay.pool}` : ""}
            {bay.ledCapable ? "" : " · no locate LED"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-2 text-gc-faint transition-colors duration-150 ease-snap hover:bg-gc-surface-hover hover:text-gc-ink"
          aria-label="Close"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <SmartStats bay={bay} />

      {isOwner && bay.occupied && !bay.offline ? (
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap gap-2">
            {bay.ledCapable ? (
              <button
                type="button"
                disabled={locateMut.isPending}
                onClick={() => locateMut.mutate()}
                className={`${btn} ${locating ? "bg-accent-red-20 text-accent-red-90 hover:bg-accent-red-30" : ""}`}
              >
                <Lightbulb className="size-4 opacity-60" aria-hidden="true" />
                {locating ? "Stop locate" : "Locate"}
              </button>
            ) : null}
            {bay.pool !== "tank_main" ? (
              <button
                type="button"
                disabled={spindownMut.isPending}
                onClick={() => spindownMut.mutate()}
                className={btn}
              >
                <Power className="size-4 text-gc-faint" aria-hidden="true" />
                Spin down
              </button>
            ) : null}
            {bay.pool ? (
              <button
                type="button"
                aria-expanded={showDanger}
                onClick={() => setShowDanger((s) => !s)}
                className={`${btn} text-accent-red-80`}
              >
                {showDanger ? "Cancel" : "Offline drive…"}
              </button>
            ) : null}
          </div>

          {showDanger && bay.pool ? (
            <OfflineForm bay={bay} pool={bay.pool} onDone={onDone} onErr={onErr} />
          ) : null}

          {msg ? (
            <p className={`text-sm ${msg.ok ? "text-accent-green-80" : "text-accent-red-80"}`}>
              {msg.text}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

/** The drive's SMART figures, or the reason there are none. */
function SmartStats({ bay }: Readonly<{ bay: BayInfo }>) {
  const enabled = bay.occupied && !bay.offline && Boolean(bay.serial)
  const {
    data: smart,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["storage", "smart", bay.serial],
    queryFn: () => fetchSmart(bay.serial as string),
    enabled,
  })

  if (bay.offline) {
    return (
      <p className="text-amber-800 text-sm">
        Drive seated but not linking (no SATA connection); SMART unavailable. Reseat the drive.
      </p>
    )
  }
  if (!bay.occupied) return <p className="text-gc-faint text-sm">Empty bay.</p>
  if (isLoading) {
    return (
      <p className="flex items-center gap-2 py-6 text-gc-faint text-sm">
        <Spinner name="scanning" size={18} className="text-gc-ink" />
        Reading SMART
      </p>
    )
  }
  if (error) {
    return (
      <p className="text-accent-red-80 text-sm">
        {error instanceof Error ? error.message : "Failed to load SMART"}
      </p>
    )
  }
  if (!smart) return null
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <Stat label="Health" value={smart.health} warn={smart.health !== "PASSED"} />
      <Stat label="Temp" value={smart.temperatureC ? `${smart.temperatureC}°C` : undefined} />
      <Stat label="Power-on" value={smart.powerOnHours ? `${smart.powerOnHours} h` : undefined} />
      <Stat label="Start/stop" value={smart.startStopCount} />
      <Stat label="Power cycles" value={smart.powerCycleCount} />
      <Stat label="Load cycles" value={smart.attributes.find((a) => a.id === 193)?.rawInt} />
      <Stat
        label="Pending sectors"
        value={smart.pendingSectors}
        warn={(smart.pendingSectors ?? 0) > 0}
      />
      <Stat
        label="Reallocated"
        value={smart.reallocatedSectors}
        warn={(smart.reallocatedSectors ?? 0) > 0}
      />
      <Stat
        label="Offline uncorr."
        value={smart.offlineUncorrectable}
        warn={(smart.offlineUncorrectable ?? 0) > 0}
      />
    </dl>
  )
}

type OfflineFormProps = {
  bay: BayInfo
  pool: string
  onDone: (r: ActionResult) => void
  onErr: (e: unknown) => void
}

/** Taking a drive out of its pool: the typed serial and the op password guard it. */
function OfflineForm({ bay, pool, onDone, onErr }: Readonly<OfflineFormProps>) {
  const [typed, setTyped] = useState("")
  const [pw, setPw] = useState("")
  const offlineMut = useMutation({
    mutationFn: () =>
      storageAction("zpool", {
        action: "offline",
        pool,
        target: bay.serial,
        password: pw,
      }),
    onSuccess: (r) => {
      onDone(r)
      setTyped("")
      setPw("")
    },
    onError: onErr,
  })
  const canOffline = typed === bay.serial && pw.length > 0

  return (
    <div className="space-y-2 rounded-lg bg-accent-red-10 p-3">
      <p className="text-accent-red-90 text-sm">
        Offlining degrades <span className="font-mono">{pool}</span> redundancy. Type the serial{" "}
        <span className="font-mono">{bay.serial}</span> and the op password.
      </p>
      <input
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        placeholder="Type the serial to confirm"
        aria-label="Serial"
        className={`${field} font-mono`}
      />
      <input
        type="password"
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        placeholder="Op password"
        aria-label="Op password"
        className={field}
      />
      <button
        type="button"
        disabled={!canOffline || offlineMut.isPending}
        onClick={() => offlineMut.mutate()}
        className={`${btn} w-full justify-center bg-accent-red-20 text-accent-red-90 hover:bg-accent-red-30`}
      >
        {offlineMut.isPending ? "Offlining…" : `Offline ${bay.serial}`}
      </button>
    </div>
  )
}
