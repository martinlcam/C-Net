"use client"

import { useQuery } from "@tanstack/react-query"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useEffect, useMemo, useState } from "react"
import { Card } from "@/stories/card/card"
import { ActivityStrip } from "./ActivityStrip"
import { Battery } from "./Battery"
import {
  poolTone,
  powerLine,
  rate,
  scanSummary,
  storageState,
  type Tone,
  usageTone,
} from "./display"
import { bytes, percent, uptime } from "./format"
import { LoadDial } from "./LoadDial"
import {
  type BatteryModel,
  batteryModel,
  diskRate,
  type LiveFrame,
  type LiveUps,
  mergeActivity,
  netRate,
  newestWith,
  nodeNetRate,
  rateSeries,
  zfsRate,
} from "./live"
import { Num } from "./Num"
import {
  fetchOverview,
  fetchRrd,
  type ProxmoxOverview as OverviewData,
  OverviewError,
  type OverviewGuest,
  type OverviewStorage,
  type OverviewUps,
  type RrdPoint,
} from "./overview-api"
import { type Range, RangeToggle } from "./RangeToggle"
import { ServiceDots } from "./ServiceDots"
import { Sparkline } from "./Sparkline"
import { Thermals } from "./Thermals"
import { useHostLive } from "./use-host-live"

/*
 * Read-only view of the proxbox environment, drawn as a rack elevation: a power rail down
 * the left edge takes the UPS's colour, and the node, each container and each storage hang
 * off it as slots. Identity, storage, tasks and services come from the REST overview every
 * 15 s; what moves (CPU, memory, network, disk, temperatures, the UPS) comes from the host
 * agent's 2 s frames, with the last three minutes replayed on load so the charts are full
 * on arrival. The node charts can look back an hour or a day through Proxmox's RRD.
 */

const RAIL: Record<Tone, string> = {
  ok: "bg-accent-green-60",
  warn: "bg-yellow-500",
  bad: "bg-accent-red-60",
  none: "bg-gc-bevel-light",
}
const FILL: Record<Tone, string> = {
  ok: "bg-gc-ink",
  warn: "bg-yellow-500",
  bad: "bg-accent-red-60",
  none: "bg-gc-bevel-light",
}
const TEXT: Record<Tone, string> = {
  ok: "text-accent-green-70",
  warn: "text-yellow-600",
  bad: "text-accent-red-70",
  none: "text-gc-faint",
}
const BATTERY_TONE: Record<BatteryModel["mode"], Tone> = {
  full: "ok",
  charging: "ok",
  draining: "warn",
  critical: "bad",
  unknown: "none",
}
const SPRING = { type: "spring", stiffness: 80, damping: 20 } as const

/** The REST snapshot's UPS reading in the live frame's shape, for before a frame arrives. */
function liveUpsFromRest(ups: OverviewUps | null): LiveUps | null {
  if (!ups) return null
  const nominal =
    ups.loadWatts !== null && ups.loadPercent
      ? Math.round(ups.loadWatts / (ups.loadPercent / 100))
      : null
  return { ...ups, nominalWatts: nominal }
}

export function ProxmoxOverview() {
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ["proxmox", "overview"],
    queryFn: fetchOverview,
    refetchInterval: 15000,
    retry: (count, err) => !(err instanceof OverviewError && err.status < 500) && count < 2,
  })
  const live = useHostLive(Boolean(data))
  const [range, setRange] = useState<Range>("live")
  const rrd = useQuery({
    queryKey: ["proxmox", "rrd", range],
    queryFn: () => fetchRrd(range === "day" ? "day" : "hour"),
    enabled: Boolean(data) && range !== "live",
    refetchInterval: 60_000,
    staleTime: 30_000,
  })
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000)
    return () => clearInterval(id)
  }, [])
  const names = useMemo(
    () => new Map((data?.guests ?? []).map((g) => [g.vmid, g.name] as const)),
    [data]
  )
  const activity = useMemo(
    () => mergeActivity(live.events, data?.tasks ?? [], names),
    [live.events, data, names]
  )

  if (isLoading) {
    return (
      <Shell tone="none">
        <p className="px-6 py-8 text-gc-faint">Reading the host…</p>
      </Shell>
    )
  }
  if (error || !data) {
    const e = error instanceof OverviewError ? error : null
    const text =
      e?.status === 403
        ? "Only the host owner can see the environment."
        : e?.status === 401
          ? "Sign in to see the host."
          : (e?.message ?? "The host did not answer.")
    return (
      <Shell tone="none">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-6">
          <p className="text-gc-ink-soft">{text}</p>
          {e && e.status >= 500 ? (
            <button
              type="button"
              onClick={() => refetch()}
              className="rounded border border-gc-surface-hover px-3 py-1 text-gc-ink-soft text-sm hover:bg-gc-surface"
            >
              Try again
            </button>
          ) : null}
        </div>
      </Shell>
    )
  }

  const latest = live.latest
  const ups = latest ? latest.ups : liveUpsFromRest(data.ups)
  const battery = batteryModel(ups, live.frames)
  const power = powerLine(ups)
  return (
    <Shell tone={BATTERY_TONE[battery.mode]}>
      <NodeStrip
        data={data}
        frames={live.frames}
        latest={latest}
        ups={ups}
        battery={battery}
        powerText={power.text}
        connected={live.connected}
        range={range}
        onRange={setRange}
        rrd={range === "live" ? null : (rrd.data ?? null)}
      />
      <ActivityStrip items={activity} now={now} />
      <Band title="Containers and VMs">
        {data.guests.length === 0 ? (
          <p className="px-6 py-3 text-gc-faint">No guests on this node.</p>
        ) : (
          data.guests.map((g) => <GuestRow key={g.vmid} guest={g} frames={live.frames} />)
        )}
      </Band>
      <Band title="Storage">
        {data.storages.map((s) => (
          <StorageRow key={s.storage} storage={s} frames={live.frames} />
        ))}
      </Band>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 pt-3 pb-4">
        <ServiceDots services={data.services} />
        <p className="text-gc-faint text-xs tabular-nums">
          {live.connected
            ? `Live, ${live.frames.length * 2} s of history. Storage read at ${new Date(data.fetchedAt).toLocaleTimeString()}.`
            : `Read at ${new Date(data.fetchedAt).toLocaleTimeString()}, refreshes every 15 seconds.`}
        </p>
      </div>
    </Shell>
  )
}

function Shell({ tone, children }: Readonly<{ tone: Tone; children: React.ReactNode }>) {
  const still = useReducedMotion()
  const breathing = !still && tone !== "none"
  return (
    <Card className="relative overflow-hidden pl-1">
      <motion.span
        aria-hidden
        className={`absolute inset-y-0 left-0 w-1 ${RAIL[tone]}`}
        initial={false}
        animate={breathing ? { opacity: [1, 0.55, 1] } : { opacity: 1 }}
        transition={
          breathing
            ? { duration: 3, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }
            : { duration: 0 }
        }
      />
      {children}
    </Card>
  )
}

type NodeSeries = { cpu: number[]; mem: number[]; netIn: number[]; netOut: number[]; span: string }

/** The node's charts over the chosen span: the live buffer, or Proxmox's RRD for longer. */
function nodeSeries(range: Range, frames: LiveFrame[], rrd: RrdPoint[] | null): NodeSeries {
  if (range !== "live" && rrd) {
    return {
      cpu: rrd.map((p) => p.cpu * 100),
      mem: rrd.map((p) => percent(p.memused, p.memtotal)),
      netIn: rrd.map((p) => p.netin),
      netOut: rrd.map((p) => p.netout),
      span: range === "day" ? "last 24 hours" : "last hour",
    }
  }
  const net = rateSeries(frames, nodeNetRate)
  return {
    cpu: frames.map((f) => f.node.cpu * 100),
    mem: frames.map((f) => percent(f.node.mem, f.node.maxmem)),
    netIn: net.map((r) => r.inBps),
    netOut: net.map((r) => r.outBps),
    span: `last ${frames.length * 2} seconds`,
  }
}

function NodeStrip({
  data,
  frames,
  latest,
  ups,
  battery,
  powerText,
  connected,
  range,
  onRange,
  rrd,
}: Readonly<{
  data: OverviewData
  frames: LiveFrame[]
  latest: LiveFrame | null
  ups: LiveUps | null
  battery: BatteryModel
  powerText: string
  connected: boolean
  range: Range
  onRange: (r: Range) => void
  rrd: RrdPoint[] | null
}>) {
  const n = data.node
  const node = latest?.node
  const cpuPercent = node ? node.cpu * 100 : n.cpuPercent
  const iowaitPercent = (node?.iowait ?? 0) * 100
  const cores = node?.cores ?? n.cpuCores
  const memUsed = node ? node.mem : n.memoryUsed
  const memTotal = node ? node.maxmem : n.memoryTotal
  const up = node ? node.uptimeSeconds : n.uptimeSeconds
  const root = percent(n.rootUsed, n.rootTotal)
  const nominal = ups?.nominalWatts ?? 900
  const tone = BATTERY_TONE[battery.mode]
  const series = useMemo(() => nodeSeries(range, frames, rrd), [range, frames, rrd])
  // Frames older than the agent that added sensors lack them; show the newest reading we have.
  const sensors = newestWith(frames, (f) => f.sensors)
  const netNow =
    frames.length > 1 ? nodeNetRate(frames[frames.length - 2], frames[frames.length - 1]) : null

  const cpuDetail = [
    `${cores} cores`,
    node?.cpuMhz ? `${(node.cpuMhz / 1000).toFixed(1)} GHz` : "",
    node?.loadavg && node.loadavg.length > 0 ? `load ${node.loadavg[0].toFixed(2)}` : "",
    iowaitPercent >= 0.5 ? `${iowaitPercent.toFixed(1)}% waiting on disk` : "",
  ]
    .filter(Boolean)
    .join(", ")
  const memDetail = [
    `${bytes(memUsed)} of ${bytes(memTotal)}`,
    node?.swap ? `swap ${bytes(node.swap)}` : "",
  ]
    .filter(Boolean)
    .join(", ")

  return (
    <div className="border-gc-surface-hover border-b px-6 pt-5 pb-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="font-semibold text-2xl text-gc-ink">{n.name}</h2>
        <span className="text-gc-ink-soft tabular-nums">up {uptime(up)}</span>
        {connected ? (
          <span className="flex items-center gap-1 text-gc-faint text-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-accent-green-60" aria-hidden />
            <span>live</span>
          </span>
        ) : null}
        <div className="ml-auto flex items-center gap-3">
          <Battery model={battery} />
          <LoadDial watts={ups?.loadWatts ?? null} nominal={nominal} />
          <div className="text-right">
            <p className={`${TEXT[tone]} text-sm`}>{powerText}</p>
            <p className="text-gc-faint text-xs tabular-nums">
              {ups && ups.loadWatts !== null ? (
                <>
                  <Num value={ups.loadWatts} suffix=" W" /> of {nominal} W
                  {battery.drainPercentPerMinute !== null
                    ? `, draining ${battery.drainPercentPerMinute.toFixed(1)}% a minute`
                    : ""}
                </>
              ) : (
                "no load reading"
              )}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-gc-faint text-xs">{series.span}</span>
        <RangeToggle value={range} onChange={onRange} />
      </div>
      <div className="mt-2 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        <Gauge
          label="CPU"
          value={cpuPercent}
          secondary={iowaitPercent}
          detail={cpuDetail}
          series={series.cpu}
          seriesLabel={`CPU, ${series.span}`}
        />
        <Gauge
          label="Memory"
          value={percent(memUsed, memTotal)}
          detail={memDetail}
          series={series.mem}
          seriesLabel={`Memory, ${series.span}`}
        />
        <Gauge
          label="Root disk"
          value={root}
          detail={`${bytes(n.rootUsed)} of ${bytes(n.rootTotal)}`}
        />
        <div>
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-gc-ink-soft">Network</span>
            <span className="text-gc-ink text-sm tabular-nums">
              {netNow ? `${rate(netNow.inBps)} in` : "—"}
            </span>
          </div>
          <Sparkline
            values={series.netIn}
            secondary={series.netOut}
            width={160}
            height={22}
            label={`Host network in and out, ${series.span}`}
          />
          <p className="mt-1 text-gc-faint text-xs tabular-nums">
            {netNow ? `${rate(netNow.outBps)} out, uplink` : "waiting for the first frames"}
          </p>
        </div>
      </div>

      {sensors ? (
        <div className="mt-4">
          <Thermals temps={sensors.temps} fans={sensors.fans} />
        </div>
      ) : null}
    </div>
  )
}

function Gauge({
  label,
  value,
  secondary,
  detail,
  series,
  seriesLabel,
}: Readonly<{
  label: string
  value: number
  /** A second share drawn after the first, in amber: CPU time waiting on disk. */
  secondary?: number
  detail: string
  series?: number[]
  seriesLabel?: string
}>) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-gc-ink-soft">{label}</span>
        <span className="text-gc-ink">
          <Num value={value} suffix="%" />
        </span>
      </div>
      <Bar value={value} secondary={secondary} tone={usageTone(value)} />
      {series && seriesLabel ? (
        <div className="mt-1.5">
          <Sparkline values={series} width={160} height={22} label={seriesLabel} />
        </div>
      ) : null}
      <p className="mt-1 text-gc-faint text-xs tabular-nums">{detail}</p>
    </div>
  )
}

function Bar({
  value,
  secondary = 0,
  tone,
}: Readonly<{ value: number; secondary?: number; tone: Tone }>) {
  const still = useReducedMotion()
  const v = Math.max(0, Math.min(100, value))
  const s = Math.max(0, Math.min(100 - v, secondary))
  return (
    <div className="relative mt-1 h-1 w-full overflow-hidden rounded-full bg-gc-surface-hover">
      <motion.div
        className={`absolute inset-y-0 left-0 ${FILL[tone]}`}
        initial={false}
        animate={{ width: `${v}%` }}
        transition={still ? { duration: 0 } : SPRING}
      />
      {s > 0 ? (
        <motion.div
          className="absolute inset-y-0 bg-yellow-500/70"
          initial={false}
          animate={{ left: `${v}%`, width: `${s}%` }}
          transition={still ? { duration: 0 } : SPRING}
        />
      ) : null}
    </div>
  )
}

function Band({ title, children }: Readonly<{ title: string; children: React.ReactNode }>) {
  return (
    <section className="border-gc-surface-hover border-b">
      <h3 className="px-6 pt-4 pb-1 font-medium text-gc-ink-soft text-sm">{title}</h3>
      <div className="pb-2">{children}</div>
    </section>
  )
}

function GuestRow({ guest, frames }: Readonly<{ guest: OverviewGuest; frames: LiveFrame[] }>) {
  const [open, setOpen] = useState(false)
  const still = useReducedMotion()
  const latest = frames[frames.length - 1]
  const liveGuest = latest?.guests.find((g) => g.vmid === guest.vmid)
  const status = liveGuest?.status ?? guest.status
  const running = status === "running"
  const cpu = running ? (liveGuest ? liveGuest.cpu : (guest.cpu ?? 0)) * 100 : 0
  const memUsed = liveGuest ? liveGuest.mem : guest.mem
  const memMax = liveGuest ? liveGuest.maxmem : guest.maxmem
  const mem = percent(memUsed, memMax)
  const diskUsed = liveGuest?.disk || guest.disk
  const diskMax = liveGuest?.maxdisk || guest.maxdisk
  const disk = percent(diskUsed, diskMax)
  const up = liveGuest ? liveGuest.uptimeSeconds : guest.uptimeSeconds
  const net = useMemo(
    () => rateSeries(frames, (p, n) => netRate(p, n, guest.vmid)).map((r) => r.inBps + r.outBps),
    [frames, guest.vmid]
  )
  const io = useMemo(
    () => rateSeries(frames, (p, n) => diskRate(p, n, guest.vmid)),
    [frames, guest.vmid]
  )
  const netNow = net[net.length - 1] ?? 0
  const ioNow = io[io.length - 1] ?? { readBps: 0, writeBps: 0 }
  // The pulse is the CPU: wider and quicker the busier the guest.
  const pulse = Math.min(1, cpu / 100)
  return (
    <motion.div
      initial={false}
      animate={{ opacity: running ? 1 : 0.6 }}
      transition={still ? { duration: 0 } : { duration: 0.4 }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="grid w-full grid-cols-[auto_3rem_1fr] items-center gap-x-3 px-6 py-2 text-left hover:bg-gc-surface sm:grid-cols-[auto_3rem_minmax(8rem,1.4fr)_5rem_minmax(6rem,1fr)_minmax(6rem,1fr)_6.5rem_6.5rem] lg:grid-cols-[auto_3rem_minmax(8rem,1.4fr)_5rem_minmax(6rem,1fr)_minmax(6rem,1fr)_6.5rem_6.5rem_8rem]"
      >
        <span className="relative flex h-3 w-3 items-center justify-center">
          {running && !still ? (
            <motion.span
              aria-hidden
              className="absolute inset-0 rounded-full bg-accent-green-60"
              animate={{ scale: [1, 1 + pulse * 1.6, 1], opacity: [0.5, 0, 0.5] }}
              transition={{
                duration: Math.max(0.6, 2.4 - pulse * 1.6),
                repeat: Number.POSITIVE_INFINITY,
                ease: "easeOut",
              }}
            />
          ) : null}
          <span
            aria-hidden
            className={`relative h-2.5 w-2.5 rounded-full border-2 ${running ? "border-accent-green-60 bg-accent-green-60" : "border-gc-bevel-light"}`}
          />
          <span className="sr-only">{running ? "running" : status}</span>
        </span>
        <span className="text-gc-faint tabular-nums">{guest.vmid}</span>
        <span className="truncate text-gc-ink">
          {guest.name || "unnamed"}
          <span className="ml-2 text-gc-faint text-xs">
            {guest.type === "qemu" ? "VM" : "container"}
          </span>
        </span>
        <span className="hidden text-gc-ink-soft text-sm tabular-nums sm:block">
          {running ? uptime(up) : status}
        </span>
        <Cell label="mem" value={mem} text={bytes(memUsed)} />
        <Cell label="disk" value={disk} text={bytes(diskUsed)} />
        <Trace
          label="net"
          text={`${rate(netNow)}`}
          values={net}
          srLabel={`${guest.name} network, last ${net.length * 2} seconds`}
        />
        <Trace
          label="io"
          text={rate(ioNow.readBps + ioNow.writeBps)}
          values={io.map((r) => r.readBps)}
          secondary={io.map((r) => r.writeBps)}
          srLabel={`${guest.name} disk reads and writes, last ${io.length * 2} seconds`}
        />
        <span className="hidden text-gc-ink-soft text-sm tabular-nums lg:block">
          {guest.ips[0] ?? ""}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.dl
            key="detail"
            initial={still ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={still ? undefined : { height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="grid grid-cols-2 gap-x-6 gap-y-1 overflow-hidden bg-gc-surface px-6 text-sm sm:grid-cols-4 sm:pl-[4.5rem]"
          >
            <div className="col-span-full h-3" aria-hidden />
            <Fact
              k="CPU"
              v={
                running
                  ? `${cpu.toFixed(1)}% of ${liveGuest?.cpus ?? guest.cpus ?? "?"} cores`
                  : "stopped"
              }
            />
            <Fact k="Memory" v={`${bytes(memUsed)} of ${bytes(memMax)}`} />
            <Fact k="Disk" v={`${bytes(diskUsed)} of ${bytes(diskMax)}`} />
            <Fact k="Disk IO" v={`${rate(ioNow.readBps)} read, ${rate(ioNow.writeBps)} write`} />
            <Fact
              k="Network"
              v={`${bytes(liveGuest?.netin ?? guest.netin)} in, ${bytes(liveGuest?.netout ?? guest.netout)} out`}
            />
            {liveGuest?.diskread !== undefined ? (
              <Fact
                k="Since boot"
                v={`${bytes(liveGuest.diskread)} read, ${bytes(liveGuest.diskwrite)} written`}
              />
            ) : null}
            {guest.ips.length > 0 ? <Fact k="Addresses" v={guest.ips.join(", ")} /> : null}
            <div className="col-span-full h-3" aria-hidden />
          </motion.dl>
        ) : null}
      </AnimatePresence>
    </motion.div>
  )
}

function Cell({ label, value, text }: Readonly<{ label: string; value: number; text: string }>) {
  return (
    <span className="hidden sm:block">
      <span className="flex justify-between text-gc-faint text-xs">
        <span>{label}</span>
        <span className="tabular-nums">{text}</span>
      </span>
      <Bar value={value} tone={usageTone(value)} />
    </span>
  )
}

/** A labelled sparkline cell: the current rate on the right, the recent shape beneath. */
function Trace({
  label,
  text,
  values,
  secondary,
  srLabel,
}: Readonly<{
  label: string
  text: string
  values: number[]
  secondary?: number[]
  srLabel: string
}>) {
  return (
    <span className="hidden sm:block">
      <span className="flex justify-between text-gc-faint text-xs">
        <span>{label}</span>
        <span className="tabular-nums">{text}</span>
      </span>
      <Sparkline values={values} secondary={secondary} width={96} height={16} label={srLabel} />
    </span>
  )
}

function Fact({ k, v }: Readonly<{ k: string; v: string }>) {
  return (
    <div>
      <dt className="text-gc-faint text-xs">{k}</dt>
      <dd className="text-gc-ink tabular-nums">{v}</dd>
    </div>
  )
}

function StorageRow({
  storage,
  frames,
}: Readonly<{ storage: OverviewStorage; frames: LiveFrame[] }>) {
  const used = percent(storage.used, storage.total)
  const pool = storage.pool
  const tone: Tone = !storage.active ? "none" : pool ? poolTone(pool.state) : usageTone(used)
  const state = storageState(storage)
  const hasIo =
    storage.type === "zfspool" &&
    newestWith(frames, (f) => f.zfs?.find((z) => z.pool === storage.storage)) !== undefined
  const io = useMemo(
    () => (hasIo ? rateSeries(frames, (p, n) => zfsRate(p, n, storage.storage)) : []),
    [frames, storage.storage, hasIo]
  )
  const ioNow = io[io.length - 1] ?? { readBps: 0, writeBps: 0 }
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 px-6 py-2 sm:grid-cols-[auto_minmax(8rem,1.4fr)_7rem_minmax(10rem,2fr)_7rem_8rem]">
      <span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${RAIL[tone]}`} />
      <span className="truncate text-gc-ink">
        {storage.storage}
        <span className="ml-2 text-gc-faint text-xs">{storage.type}</span>
      </span>
      <span className={`hidden text-sm sm:block ${TEXT[tone]}`}>{state}</span>
      <span className="hidden sm:block">
        {storage.active && storage.total ? (
          <>
            <span className="flex justify-between text-gc-faint text-xs tabular-nums">
              <span>{bytes(storage.used)} used</span>
              <span>{bytes(storage.total)}</span>
            </span>
            <Bar value={used} tone={tone === "none" ? "none" : usageTone(used)} />
          </>
        ) : null}
      </span>
      {hasIo ? (
        <Trace
          label="io"
          text={rate(ioNow.readBps + ioNow.writeBps)}
          values={io.map((r) => r.readBps)}
          secondary={io.map((r) => r.writeBps)}
          srLabel={`${storage.storage} reads and writes, last ${io.length * 2} seconds`}
        />
      ) : (
        <span className="hidden sm:block" />
      )}
      <span className="hidden text-gc-faint text-xs sm:block">
        {pool ? scanSummary(pool.scan) : ""}
      </span>
    </div>
  )
}
