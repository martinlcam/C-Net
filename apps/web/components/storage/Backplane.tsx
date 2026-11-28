"use client"

import type { BayController, BayInfo, PoolStatus } from "@cnet/engine"
import { caption } from "@/app/cnet/dashboard/_components/dash-page"
import { Bay } from "./Bay"
import { deriveBayStatus } from "./bay-status"
import { Chip } from "./ui"
import type { BayLive } from "./use-bay-live"

type BackplaneProps = {
  bays: BayInfo[]
  pools: PoolStatus[]
  live?: BayLive
  selectedBay?: number
  onSelect?: (bay: BayInfo) => void
}

const CONTROLLER: Record<BayController, string> = { hba: "LSI HBA", ahci: "AHCI" }

const LEGEND = [
  { dot: "bg-accent-green-60", label: "Online" },
  { dot: "bg-amber-400", label: "Standby" },
  { dot: "bg-amber-500", label: "Powered down" },
  { dot: "bg-secondary-blue-60", label: "Resilver" },
  { dot: "bg-accent-red-60", label: "Fault" },
]

const two = (n: number) => String(n).padStart(2, "0")

/**
 * The proxbox 12-bay backplane, drawn head-on (four bays to a row) to match the
 * physical Supermicro JMCD-12S4. Bays run in slot order and are grouped by the
 * controller they hang off: the top eight on the HBA, the bottom four on AHCI.
 */
export function Backplane({ bays, pools, live, selectedBay, onSelect }: Readonly<BackplaneProps>) {
  const poolByName = new Map(pools.map((p) => [p.name, p]))
  const ordered = [...bays].sort((a, b) => a.bayIndex - b.bayIndex)
  const groups = new Map<BayController, BayInfo[]>()
  for (const bay of ordered)
    groups.set(bay.controller, [...(groups.get(bay.controller) ?? []), bay])

  return (
    <section className="rounded-lg bg-gc-surface p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-gc-ink text-lg leading-none tracking-tight">Bays</h3>
          <p className={`${caption} mt-2`}>{ordered.length} bay chassis · front view</p>
        </div>
        <LiveChip live={live} />
      </div>

      <div className="flex items-stretch gap-2 sm:gap-3">
        <RackEar />
        <div className="min-w-0 flex-1 space-y-4">
          {[...groups].map(([controller, group]) => {
            const names = [...new Set(group.map((b) => b.pool).filter(Boolean))].join(", ")
            return (
              <div key={controller}>
                <div className={`${caption} mb-2 flex items-center gap-3`}>
                  <span>
                    {two(group[0].bayIndex)}–{two(group[group.length - 1].bayIndex)} ·{" "}
                    {CONTROLLER[controller]}
                    {names ? ` · ${names}` : ""}
                  </span>
                  <span className="h-px flex-1 bg-gc-bevel-light" aria-hidden="true" />
                </div>
                <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                  {group.map((bay) => {
                    const pool = bay.pool ? poolByName.get(bay.pool) : undefined
                    const liveState = bay.serial ? live?.bySerial.get(bay.serial) : undefined
                    return (
                      <Bay
                        key={bay.bayIndex}
                        bay={bay}
                        status={deriveBayStatus(bay, pool, liveState)}
                        live={liveState}
                        selected={selectedBay === bay.bayIndex}
                        onSelect={onSelect}
                      />
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        <RackEar />
      </div>

      <ul className={`${caption} mt-4 flex flex-wrap gap-x-4 gap-y-1`}>
        {LEGEND.map(({ dot, label }) => (
          <li key={label} className="flex items-center gap-1.5">
            <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
    </section>
  )
}

/* Whether the lamps are being fed: live, live but the agent has stalled, or polled only. */
function LiveChip({ live }: Readonly<{ live?: BayLive }>) {
  if (!live?.connected) return <Chip tone="idle">Polling</Chip>
  if (live.silent) return <Chip tone="warn">Agent silent</Chip>
  return <Chip tone="ok">Live</Chip>
}

/* The chassis' rack ear: a dark rail with its two screws. */
function RackEar() {
  return (
    <div
      className="hidden w-2.5 flex-col items-center justify-between rounded-full bg-gc-ink py-2 sm:flex"
      aria-hidden="true"
    >
      <span className="size-1 rounded-full bg-gc-bevel-dark" />
      <span className="size-1 rounded-full bg-gc-bevel-dark" />
    </div>
  )
}
