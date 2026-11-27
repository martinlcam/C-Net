"use client"

import { motion, useReducedMotion } from "framer-motion"
import { Badge } from "@/stories/badge/badge"

type MetricsCardProps = {
  title: string
  value: number
  unit?: string
  subtitle?: string
  variant?: "default" | "success" | "warning" | "destructive"
}

const SNAP = [0.22, 1, 0.36, 1] as const

const fills = {
  default: "bg-gc-blue",
  success: "bg-gc-green",
  warning: "bg-gc-heat-2",
  destructive: "bg-accent-red-60",
}

/**
 * One reading as a soft card: the number, and for a percentage a thin meter
 * that fills to it.
 */
export function MetricsCard({
  title,
  value,
  unit = "",
  subtitle,
  variant = "default",
}: Readonly<MetricsCardProps>) {
  const reduce = useReducedMotion()
  const percent = unit === "%" ? Math.max(0, Math.min(100, value)) : null

  return (
    <div className="flex flex-col rounded-lg bg-gc-surface p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-gc-faint text-sm">{title}</h3>
        {variant !== "default" ? <Badge variant={variant}>{variant}</Badge> : null}
      </div>
      <p className="mt-5 font-semibold text-4xl text-gc-ink leading-none tracking-tight tabular-nums">
        {value.toFixed(1)}
        {unit ? <span className="ml-1 font-medium text-gc-faint text-xl">{unit}</span> : null}
      </p>
      {percent !== null && (
        <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-gc-surface-hover">
          <motion.div
            className={`h-full rounded-full ${fills[variant]}`}
            initial={reduce ? false : { width: 0 }}
            animate={{ width: `${percent}%` }}
            transition={{ duration: 0.3, ease: SNAP }}
          />
        </div>
      )}
      {subtitle ? <p className="mt-3 text-gc-faint text-sm">{subtitle}</p> : null}
    </div>
  )
}
