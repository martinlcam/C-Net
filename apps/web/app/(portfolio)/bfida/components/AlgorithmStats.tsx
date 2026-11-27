"use client"

import type { TraceStats } from "../lib/algorithm-trace"

type AlgorithmStatsProps = {
  stats: TraceStats
  className?: string
}

function Stat({ label, value }: Readonly<{ label: string; value: string | number }>) {
  return (
    <div className="flex flex-col gap-1 p-3 rounded-lg border border-gc-surface-hover bg-gc-surface/60">
      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-gc-muted">
        {label}
      </span>
      <span className="text-lg font-semibold text-gc-ink font-mono tabular-nums">{value}</span>
    </div>
  )
}

export function AlgorithmStats({ stats, className }: Readonly<AlgorithmStatsProps>) {
  const directionLabel = stats.direction === "forward" ? "forward ->" : "<- backward"

  return (
    <div className={`flex flex-col gap-2 ${className ?? ""}`}>
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-gc-muted">
          Search state
        </span>
        {stats.intersection && (
          <span className="text-[10px] uppercase tracking-wider text-gc-ink bg-gc-violet/40 rounded-full px-2.5 py-0.5 font-medium">
            frontier intersection!
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <Stat label="Direction" value={directionLabel} />
        <Stat label="Cutoff" value={stats.cutoff} />
        <Stat label="f = g + h" value={`${stats.f} = ${stats.g} + ${stats.h}`} />
        <Stat label="Nodes expanded" value={stats.nodesExpanded.toLocaleString()} />
        <Stat label="Frontier ->" value={stats.frontierForward.toLocaleString()} />
        <Stat label="<- Frontier" value={stats.frontierBackward.toLocaleString()} />
      </div>
    </div>
  )
}
