"use client"

import type { OverviewService } from "./overview-api"

/** Only meaningful in a cluster; on a single node they stay stopped and that is fine. */
const CLUSTER_ONLY = new Set(["corosync", "pve-ha-crm", "pve-ha-lrm"])

/**
 * The pve daemons as a row of dots: green when running, hollow when stopped. A stopped
 * service is only amber when systemd says it should have started and it is not one of
 * the cluster services a lone node never runs.
 */
export function ServiceDots({ services }: Readonly<{ services: OverviewService[] }>) {
  if (services.length === 0) return null
  const running = services.filter((s) => s.running).length
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span className="text-gc-ink-soft tabular-nums">
        {running} of {services.length} services running
      </span>
      {services.map((s) => {
        const dot = s.running
          ? "bg-accent-green-60 border-accent-green-60"
          : s.enabled && !CLUSTER_ONLY.has(s.name)
            ? "border-yellow-500"
            : "border-gc-bevel-light"
        return (
          <span
            key={s.name}
            className="flex items-center gap-1 text-gc-faint"
            title={`${s.description || s.name}: ${s.state}`}
          >
            <span
              aria-hidden
              className={`h-1.5 w-1.5 rounded-full border transition-colors duration-500 ${dot}`}
            />
            {s.name}
          </span>
        )
      })}
    </div>
  )
}
