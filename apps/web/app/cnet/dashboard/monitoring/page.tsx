"use client"

import type { NodeMetrics } from "@cnet/engine"
import { useQuery } from "@tanstack/react-query"
import { MetricsCard } from "@/components/MetricsCard"
import { Boxes, caption, DashPage, Empty, ErrorNote, Loading } from "../_components/dash-page"

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
const GB = 1024 ** 3

async function fetchMetrics(): Promise<{ nodes: NodeMetrics[]; timestamp: string }> {
  const response = await fetch(`${API_BASE}/metrics/current`, { credentials: "include" })
  if (!response.ok) {
    throw new Error("Failed to fetch metrics")
  }
  const data = await response.json()
  return data.data
}

/* green while there is room, violet as it fills, red when it is nearly full */
const level = (percent: number) =>
  percent > 80 ? "destructive" : percent > 60 ? "warning" : "success"

const gigabytes = (used: number, total: number) =>
  `${(used / GB).toFixed(2)} GB / ${(total / GB).toFixed(2)} GB`

export default function MonitoringPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["metrics", "current"],
    queryFn: fetchMetrics,
    refetchInterval: 30000, // Refetch every 30 seconds
  })

  const nodes = data?.nodes || []
  const primaryNode = nodes[0]

  if (isLoading || error || !primaryNode) {
    return (
      <DashPage title="Monitoring" note="Node metrics">
        {isLoading ? (
          <Loading label="Loading metrics" />
        ) : error ? (
          <ErrorNote>
            Error loading metrics: {error instanceof Error ? error.message : "Unknown error"}
          </ErrorNote>
        ) : (
          <Empty>No metrics data available</Empty>
        )}
      </DashPage>
    )
  }

  return (
    <DashPage title="Monitoring" note={`Node / ${primaryNode.node}`} flush>
      <Boxes className="md:grid-cols-3">
        <MetricsCard
          title="CPU usage"
          value={primaryNode.cpu.usage}
          unit="%"
          subtitle={`Node: ${primaryNode.node}`}
          variant={level(primaryNode.cpu.usage)}
        />
        <MetricsCard
          title="Memory usage"
          value={primaryNode.memory.percent}
          unit="%"
          subtitle={gigabytes(primaryNode.memory.used, primaryNode.memory.total)}
          variant={level(primaryNode.memory.percent)}
        />
        <MetricsCard
          title="Disk usage"
          value={primaryNode.disk.percent}
          unit="%"
          subtitle={gigabytes(primaryNode.disk.used, primaryNode.disk.total)}
          variant={level(primaryNode.disk.percent)}
        />
      </Boxes>

      {nodes.length > 1 ? (
        <section>
          <h2 className={`${caption} px-8 pb-3`}>All nodes</h2>
          <Boxes className="md:grid-cols-2">
            {nodes.map((node) => (
              <div key={node.node} className="rounded-lg bg-gc-surface p-6">
                <h3 className="font-semibold text-gc-ink text-lg">{node.node}</h3>
                <dl className="mt-3 grid grid-cols-3 gap-4 text-sm">
                  {(
                    [
                      ["CPU", node.cpu.usage],
                      ["Memory", node.memory.percent],
                      ["Disk", node.disk.percent],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt className={caption}>{label}</dt>
                      <dd className="mt-1 font-mono text-gc-ink tabular-nums">
                        {value.toFixed(1)}%
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </Boxes>
        </section>
      ) : null}
    </DashPage>
  )
}
