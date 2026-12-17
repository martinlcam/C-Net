"use client"

import { motion, useReducedMotion } from "framer-motion"
import { useMemo, useState } from "react"
import { Card } from "@/stories/card/card"
import { Bar } from "./Bar"
import { usageTone } from "./display"
import { uptime } from "./format"
import {
  type LiveFrame,
  type LiveSwitch,
  type LiveSwitchPort,
  newestWith,
  type PortRate,
  switchPortRates,
} from "./live"
import { Sparkline } from "./Sparkline"

/*
 * The Cisco SG300-28 between the router and proxbox, drawn from the host agent's SSH reads of
 * its CLI (deploy/host/sg300.ts): the front panel with a light per port, lit while the port has
 * a link and blinking with its traffic, then each linked port's throughput. Counters are read
 * every 15 s, so rates are 15 s averages; link state, CPU and uptime are read once a minute.
 */

/** What is plugged in where, for ports the switch itself has no description for. */
const WIRING: Record<string, string> = { gi1: "router", gi13: "proxbox" }

const W = 1000
const H = 150
const PORT_W = 40
const PORT_H = 32
const COL = 46
const GROUP_GAP = 18
const FIRST_X = 215
const TOP_Y = 44
const BOTTOM_Y = 88
const UPLINK_X = 810

/** Bits per second, the way link speeds are written. */
export function bits(bytesPerSecond: number): string {
  const b = bytesPerSecond * 8
  if (b < 1000) return `${Math.round(b)} b/s`
  if (b < 1e6) return `${(b / 1e3).toFixed(b < 1e4 ? 1 : 0)} kb/s`
  if (b < 1e9) return `${(b / 1e6).toFixed(b < 1e7 ? 2 : 1)} Mb/s`
  return `${(b / 1e9).toFixed(2)} Gb/s`
}

function role(port: LiveSwitchPort): string {
  return port.description || WIRING[port.port] || ""
}

function portNumber(port: string): number {
  return Number(port.replace(/\D/g, ""))
}

/** Where a port sits on the front panel: odd ports on the top row, even below, as on the switch. */
function place(n: number): { x: number; y: number; top: boolean } {
  const top = n % 2 === 1
  if (n <= 24) {
    const col = Math.floor((n - 1) / 2)
    return { x: FIRST_X + col * COL + (col >= 6 ? GROUP_GAP : 0), y: top ? TOP_Y : BOTTOM_Y, top }
  }
  const col = n <= 26 ? 0 : 1
  return { x: UPLINK_X + col * COL, y: top ? TOP_Y : BOTTOM_Y, top }
}

/** Share of the link a rate uses, by whichever direction is busier. */
function utilisation(rate: PortRate | undefined, speedMbps: number | null): number {
  if (!rate || !speedMbps) return 0
  return (Math.max(rate.inBps, rate.outBps) * 8 * 100) / (speedMbps * 1e6)
}

export function SwitchPanel({ frames }: Readonly<{ frames: LiveFrame[] }>) {
  const sw = newestWith(frames, (f) => f.switch)
  const [selected, setSelected] = useState<string | null>(null)
  const rates = useMemo(() => {
    const out = new Map<string, PortRate[]>()
    for (const p of sw?.ports ?? []) {
      if (p.counters) out.set(p.port, switchPortRates(frames, p.port))
    }
    return out
  }, [frames, sw])

  if (!sw) {
    return (
      <Card className="overflow-hidden">
        <p className="px-6 py-6 text-gc-faint">
          No reading from the switch yet. The host agent reads it over SSH every 15 seconds.
        </p>
      </Card>
    )
  }

  const latest = frames.at(-1)
  const age = latest ? Math.max(0, Math.round((latest.ts - sw.ts) / 1000)) : 0
  const linked = sw.ports.filter((p) => p.up)
  const now = (port: string) => rates.get(port)?.at(-1)
  const switching = linked.reduce((sum, p) => sum + (now(p.port)?.inBps ?? 0), 0)
  const shown = sw.ports.filter((p) => p.up || p.port === selected)

  return (
    <Card className="overflow-hidden">
      <div className="border-gc-surface-hover border-b px-6 pt-5 pb-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="font-semibold text-2xl text-gc-ink">{sw.model}</h2>
          <span className="text-gc-faint text-sm">{sw.name}</span>
          <span className="text-gc-ink-soft tabular-nums">up {uptime(sw.uptimeSeconds)}</span>
          {sw.firmware ? (
            <span className="text-gc-faint text-sm tabular-nums">firmware {sw.firmware}</span>
          ) : null}
        </div>
        <div className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-3">
          <Stat label="Switching" value={bits(switching)} detail="summed over linked ports" />
          <Stat
            label="Ports"
            value={`${linked.length} of ${sw.ports.length} linked`}
            detail={linked.map((p) => `${p.port} ${p.speedMbps ?? "?"} Mb/s`).join(", ") || "none"}
          />
          <div>
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-gc-ink-soft">Management CPU</span>
              <span className="text-gc-ink tabular-nums">
                {sw.cpu ? `${sw.cpu.oneMinute}%` : "—"}
              </span>
            </div>
            <Bar value={sw.cpu?.oneMinute ?? 0} tone={usageTone(sw.cpu?.oneMinute ?? 0)} />
            <p className="mt-1 text-gc-faint text-xs tabular-nums">
              {sw.cpu
                ? `1 min, ${sw.cpu.fiveMinutes}% over 5 min; forwarding is in hardware`
                : "not read yet"}
            </p>
          </div>
        </div>
      </div>

      <div className="border-gc-surface-hover border-b px-4 py-4 sm:px-6">
        <FrontPanel sw={sw} rates={rates} selected={selected} onSelect={setSelected} />
      </div>

      <div className="py-2">
        {shown.map((p) => (
          <PortRow
            key={p.port}
            port={p}
            rates={rates.get(p.port) ?? []}
            selected={p.port === selected}
          />
        ))}
      </div>
      <p className="px-6 pt-1 pb-4 text-gc-faint text-xs tabular-nums">
        Read over SSH: counters every 15 s, link state every minute. Last poll {age} s ago.
      </p>
    </Card>
  )
}

function Stat({
  label,
  value,
  detail,
}: Readonly<{ label: string; value: string; detail: string }>) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-gc-ink-soft">{label}</span>
        <span className="text-gc-ink tabular-nums">{value}</span>
      </div>
      <p className="mt-1 truncate text-gc-faint text-xs tabular-nums">{detail}</p>
    </div>
  )
}

function FrontPanel({
  sw,
  rates,
  selected,
  onSelect,
}: Readonly<{
  sw: LiveSwitch
  rates: Map<string, PortRate[]>
  selected: string | null
  onSelect: (port: string | null) => void
}>) {
  return (
    <fieldset>
      <legend className="sr-only">{`${sw.model} front panel: choose a port to see it below`}</legend>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full select-none">
        <title>{`${sw.model} front panel`}</title>
        <rect width={W} height={H} rx={8} fill="#232428" />
        <rect x={0.5} y={0.5} width={W - 1} height={H - 1} rx={8} fill="none" stroke="#3b3d43" />
        <text x={28} y={42} fill="#ececef" fontSize={17} fontWeight={600}>
          {sw.model}
        </text>
        <text x={28} y={60} fill="#8f9198" fontSize={9.5}>
          28-Port Gigabit Managed Switch
        </text>
        <Led x={30} y={100} on label="Power" />
        <Led x={30} y={118} on={sw.cpu !== null} label="System" />

        {sw.ports.map((p) => {
          const n = portNumber(p.port)
          const at = place(n)
          return (
            <Port
              key={p.port}
              port={p}
              n={n}
              x={at.x}
              y={at.y}
              top={at.top}
              rate={rates.get(p.port)?.at(-1)}
              selected={p.port === selected}
              onSelect={() => onSelect(p.port === selected ? null : p.port)}
            />
          )
        })}
        <Sfp x={UPLINK_X + COL * 2 + 8} y={TOP_Y + 3} label="27" />
        <Sfp x={UPLINK_X + COL * 2 + 8} y={BOTTOM_Y + 3} label="28" />
      </svg>
    </fieldset>
  )
}

function Led({ x, y, on, label }: Readonly<{ x: number; y: number; on: boolean; label: string }>) {
  return (
    <g>
      <circle cx={x} cy={y} r={3.5} fill={on ? "#3ccf73" : "#45474d"} />
      <text x={x + 9} y={y + 3.5} fill="#8f9198" fontSize={9.5}>
        {label}
      </text>
    </g>
  )
}

function Port({
  port,
  n,
  x,
  y,
  top,
  rate,
  selected,
  onSelect,
}: Readonly<{
  port: LiveSwitchPort
  n: number
  x: number
  y: number
  top: boolean
  rate: PortRate | undefined
  selected: boolean
  onSelect: () => void
}>) {
  const still = useReducedMotion()
  const name = role(port)
  const load = utilisation(rate, port.speedMbps)
  const busy = port.up && rate !== undefined && rate.inBps + rate.outBps > 1000
  // Busier ports blink faster, as the real activity lights do.
  const blink = 1.2 - Math.min(1, Math.log10(1 + load * 10) / 3) * 1.05
  const summary = port.up
    ? `${port.port}${name ? `, ${name}` : ""}: ${port.speedMbps} Mb/s ${port.duplex ?? ""} duplex${
        rate ? `, ${bits(rate.inBps)} in, ${bits(rate.outBps)} out` : ""
      }`
    : `${port.port}${name ? `, ${name}` : ""}: no link`
  return (
    // biome-ignore lint/a11y/useSemanticElements: an SVG group cannot be a <button>
    <g
      role="button"
      tabIndex={0}
      aria-label={summary}
      aria-pressed={selected}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onSelect()
        }
      }}
      className="cursor-pointer outline-none [&:focus-visible_.ring]:stroke-[#b392f0]"
    >
      <title>{summary}</title>
      <rect
        className="ring"
        x={x - 3}
        y={y - 3}
        width={PORT_W + 6}
        height={PORT_H + 6}
        rx={5}
        fill="none"
        stroke={selected ? "#b392f0" : "transparent"}
        strokeWidth={2}
      />
      <rect x={x} y={y} width={PORT_W} height={PORT_H} rx={3} fill="#3a3c42" />
      <rect x={x + 14} y={y + 6} width={PORT_W - 28} height={5} fill="#101114" />
      <rect x={x + 5} y={y + 10} width={PORT_W - 10} height={PORT_H - 14} rx={1.5} fill="#101114" />
      {port.up ? (
        // a cable's plug, seated in the jack
        <>
          <rect
            x={x + 7}
            y={y + 12}
            width={PORT_W - 14}
            height={PORT_H - 16}
            rx={1.5}
            fill="#5c6069"
          />
          <rect x={x + 15} y={y + 8} width={PORT_W - 30} height={5} fill="#5c6069" />
        </>
      ) : null}
      <rect
        x={x + 4}
        y={y + 3}
        width={7}
        height={3}
        rx={1}
        fill={port.up ? "#3ccf73" : "#4a4c52"}
      />
      {busy && !still ? (
        <motion.rect
          x={x + PORT_W - 11}
          y={y + 3}
          width={7}
          height={3}
          rx={1}
          fill="#f2b33d"
          animate={{ opacity: [1, 0.15, 1] }}
          transition={{ duration: blink, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
        />
      ) : (
        <rect
          x={x + PORT_W - 11}
          y={y + 3}
          width={7}
          height={3}
          rx={1}
          fill={busy ? "#f2b33d" : "#4a4c52"}
        />
      )}
      <text
        x={x + PORT_W / 2}
        y={top ? y - 7 : y + PORT_H + 14}
        textAnchor="middle"
        fill={port.up ? "#ececef" : "#8f9198"}
        fontSize={10}
      >
        {n}
      </text>
      {name && top ? (
        <text x={x + PORT_W / 2} y={y - 20} textAnchor="middle" fill="#3ccf73" fontSize={9.5}>
          {name}
        </text>
      ) : null}
      {name && !top ? (
        <text
          x={x + PORT_W / 2}
          y={y + PORT_H + 26}
          textAnchor="middle"
          fill="#3ccf73"
          fontSize={9.5}
        >
          {name}
        </text>
      ) : null}
    </g>
  )
}

/** The mini-GBIC cages beside the combo ports; empty, as nothing uses fibre here. */
function Sfp({ x, y, label }: Readonly<{ x: number; y: number; label: string }>) {
  return (
    <g aria-hidden>
      <rect x={x} y={y} width={58} height={26} rx={2} fill="#2e3035" stroke="#54575e" />
      <rect x={x + 5} y={y + 6} width={48} height={14} rx={1} fill="#101114" />
      <text x={x + 64} y={y + 17} fill="#8f9198" fontSize={9}>
        {label}F
      </text>
    </g>
  )
}

function PortRow({
  port,
  rates,
  selected,
}: Readonly<{ port: LiveSwitchPort; rates: PortRate[]; selected: boolean }>) {
  const now = rates.at(-1)
  const load = utilisation(now, port.speedMbps)
  const span =
    now && rates.length > 1 ? `last ${Math.round((now.ts - rates[0].ts) / 60_000) || 1} min` : ""
  return (
    <div
      className={`grid grid-cols-[auto_1fr_auto] items-center gap-x-3 px-6 py-2 sm:grid-cols-[auto_minmax(8rem,1fr)_8rem_7rem_7rem_minmax(8rem,1.4fr)_6rem] ${
        selected ? "bg-gc-surface" : ""
      }`}
    >
      <span
        aria-hidden
        className={`h-2.5 w-2.5 rounded-full ${port.up ? "bg-accent-green-60" : "bg-gc-bevel-light"}`}
      />
      <span className="truncate text-gc-ink">
        {port.port}
        {role(port) ? <span className="ml-2 text-gc-ink-soft text-sm">{role(port)}</span> : null}
      </span>
      <span className="text-gc-ink-soft text-sm tabular-nums">
        {port.up ? `${port.speedMbps} Mb/s ${port.duplex ?? ""}` : "no link"}
      </span>
      {now ? (
        <span className="col-span-2 col-start-2 text-gc-faint text-xs tabular-nums sm:hidden">
          {bits(now.inBps)} in, {bits(now.outBps)} out
        </span>
      ) : null}
      <span className="hidden text-sm tabular-nums sm:block">
        <span className="text-gc-faint text-xs">in </span>
        <span className="text-gc-ink">{now ? bits(now.inBps) : "—"}</span>
      </span>
      <span className="hidden text-sm tabular-nums sm:block">
        <span className="text-gc-faint text-xs">out </span>
        <span className="text-gc-ink">{now ? bits(now.outBps) : "—"}</span>
      </span>
      <span className="hidden sm:block">
        <span className="flex justify-between text-gc-faint text-xs tabular-nums">
          <span>{span}</span>
          <span>{load < 0.1 && load > 0 ? "<0.1" : load.toFixed(1)}% of link</span>
        </span>
        <Sparkline
          values={rates.map((r) => r.inBps)}
          secondary={rates.map((r) => r.outBps)}
          width={160}
          height={18}
          stretch
          label={`${port.port} in and out, ${span}`}
        />
      </span>
      <span
        className={`hidden text-right text-xs tabular-nums sm:block ${
          port.counters?.errors ? "text-accent-red-70" : "text-gc-faint"
        }`}
      >
        {port.counters ? `${port.counters.errors} errors` : ""}
      </span>
    </div>
  )
}
