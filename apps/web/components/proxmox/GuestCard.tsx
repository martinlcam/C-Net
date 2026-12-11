"use client"

import { motion, useReducedMotion } from "framer-motion"
import { useMemo } from "react"
import { Bar } from "./Bar"
import { rate, usageTone } from "./display"
import { bytes, percent, uptime } from "./format"
import { guestBrand } from "./guest-brand"
import { diskRate, type LiveFrame, netRate, rateSeries } from "./live"
import type { OverviewGuest } from "./overview-api"
import { Sparkline } from "./Sparkline"

/** A soft tint of the card's accent, gathering toward the side the backdrop sits on. */
const WASH =
  "linear-gradient(100deg, transparent 40%, color-mix(in srgb, var(--brand) var(--wash, 7%), transparent))"

/*
 * A dark card is the same card with the palette turned over: the colour utilities inside
 * it read these variables, so the text, meter tracks and rules all follow.
 */
const DARK = {
  "--color-gc-ink": "#f5f5f5",
  "--color-gc-ink-soft": "#cfcfcf",
  "--color-gc-faint": "#a3a3a3",
  "--color-gc-surface-hover": "rgb(255 255 255 / 0.11)",
  "--color-gc-bevel-light": "rgb(255 255 255 / 0.32)",
  "--wash": "15%",
}

/** One container or VM: who it is, whether it is up, and everything it is using right now. */
export function GuestCard({
  guest,
  frames,
}: Readonly<{ guest: OverviewGuest; frames: LiveFrame[] }>) {
  const still = useReducedMotion()
  const brand = guestBrand(guest.name, guest.type)
  const latest = frames[frames.length - 1]
  const liveGuest = latest?.guests.find((g) => g.vmid === guest.vmid)
  const status = liveGuest?.status ?? guest.status
  const running = status === "running"
  const cpu = running ? (liveGuest ? liveGuest.cpu : (guest.cpu ?? 0)) * 100 : 0
  const cores = liveGuest?.cpus ?? guest.cpus
  const memUsed = liveGuest ? liveGuest.mem : guest.mem
  const memMax = liveGuest ? liveGuest.maxmem : guest.maxmem
  const diskUsed = liveGuest?.disk || guest.disk
  const diskMax = liveGuest?.maxdisk || guest.maxdisk
  const up = liveGuest ? liveGuest.uptimeSeconds : guest.uptimeSeconds
  const net = useMemo(
    () => rateSeries(frames, (p, n) => netRate(p, n, guest.vmid)),
    [frames, guest.vmid]
  )
  const io = useMemo(
    () => rateSeries(frames, (p, n) => diskRate(p, n, guest.vmid)),
    [frames, guest.vmid]
  )
  const netNow = net[net.length - 1] ?? { inBps: 0, outBps: 0 }
  const ioNow = io[io.length - 1] ?? { readBps: 0, writeBps: 0 }
  const span = `last ${net.length * 2} seconds`
  const name = guest.name || "unnamed"
  // The pulse is the CPU: wider and quicker the busier the guest.
  const pulse = Math.min(1, cpu / 100)
  // A stopped guest keeps its card and its artwork; only what it would be reporting recedes.
  const dim = `transition-opacity duration-300 ease-[var(--ease-snap)] ${running ? "" : "opacity-55"}`

  return (
    <article
      aria-label={`${name}, ${running ? "running" : status}`}
      style={
        {
          "--brand": brand.accent,
          ...(brand.dark ? { ...DARK, "--color-gc-surface": brand.dark } : null),
        } as React.CSSProperties
      }
      className="@container relative flex flex-col overflow-hidden rounded-lg bg-gc-surface"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: brand.wash ?? WASH }}
      />
      {brand.backdrop ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 flex translate-x-[12%] select-none items-center [mask-image:linear-gradient(to_right,transparent,black_35%)]"
          style={{ opacity: brand.backdropOpacity ?? (brand.dark ? 0.11 : 0.055) }}
        >
          {brand.backdrop}
        </span>
      ) : null}
      <header className={`relative flex items-center gap-3 px-5 pt-4 ${dim}`}>
        {brand.mark}
        <div className="min-w-0 flex-1">
          <h3
            className={`truncate text-gc-ink text-lg leading-tight ${brand.nameClass ?? "font-semibold"}`}
          >
            {name}
          </h3>
          <p className="truncate text-[13px] text-gc-ink-soft">
            {brand.role || (guest.type === "qemu" ? "Virtual machine" : "Container")}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="flex items-center justify-end gap-1.5 text-gc-ink-soft text-sm tabular-nums">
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
            </span>
            {running ? `up ${uptime(up)}` : status}
          </p>
          <p className="text-[13px] text-gc-ink-soft tabular-nums">
            {guest.type === "qemu" ? "VM" : "CT"} {guest.vmid}
          </p>
        </div>
      </header>

      <div className={`relative mt-3.5 grid gap-x-8 gap-y-3.5 px-5 @lg:grid-cols-2 ${dim}`}>
        <div className="grid content-start gap-2.5">
          <Meter
            label="CPU"
            value={cpu}
            text={
              running
                ? `${cpu.toFixed(1)}% of ${cores ?? "?"} ${cores === 1 ? "core" : "cores"}`
                : "—"
            }
          />
          <Meter
            label="Memory"
            value={running ? percent(memUsed, memMax) : 0}
            text={running ? `${bytes(memUsed)} of ${bytes(memMax)}` : `${bytes(memMax)} set aside`}
          />
          <Meter
            label="Disk"
            value={percent(diskUsed, diskMax)}
            text={diskUsed ? `${bytes(diskUsed)} of ${bytes(diskMax)}` : `${bytes(diskMax)} volume`}
          />
        </div>
        <div className="grid grid-cols-2 content-start gap-4">
          <Trace
            label="Network"
            text={rate(netNow.inBps + netNow.outBps)}
            detail={`${rate(netNow.inBps)} in, ${rate(netNow.outBps)} out`}
            values={net.map((r) => r.inBps)}
            secondary={net.map((r) => r.outBps)}
            srLabel={`${name} network in and out, ${span}`}
          />
          <Trace
            label="Disk IO"
            text={rate(ioNow.readBps + ioNow.writeBps)}
            detail={`${rate(ioNow.readBps)} read, ${rate(ioNow.writeBps)} write`}
            values={io.map((r) => r.readBps)}
            secondary={io.map((r) => r.writeBps)}
            srLabel={`${name} disk reads and writes, ${span}`}
          />
        </div>
      </div>

      <dl
        className={`relative mt-3.5 flex flex-wrap gap-x-8 gap-y-1.5 border-gc-surface-hover border-t px-5 pt-2.5 pb-4 text-[13px] ${dim}`}
      >
        <Fact k="Address" v={guest.ips.length > 0 ? guest.ips.join(", ") : "—"} />
        <Fact
          k="Traffic since boot"
          v={
            running
              ? `${bytes(liveGuest?.netin ?? guest.netin)} in, ${bytes(liveGuest?.netout ?? guest.netout)} out`
              : "—"
          }
        />
        {running && liveGuest?.diskread !== undefined ? (
          <Fact
            k="Disk since boot"
            v={`${bytes(liveGuest.diskread)} read, ${bytes(liveGuest.diskwrite)} written`}
          />
        ) : null}
      </dl>
    </article>
  )
}

function Meter({ label, value, text }: Readonly<{ label: string; value: number; text: string }>) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="font-medium text-gc-ink">{label}</span>
        <span className="truncate text-gc-ink-soft tabular-nums">{text}</span>
      </div>
      <Bar value={value} tone={usageTone(value)} />
    </div>
  )
}

/** The recent shape of a rate in the card's accent, the second series in grey beneath it. */
function Trace({
  label,
  text,
  detail,
  values,
  secondary,
  srLabel,
}: Readonly<{
  label: string
  text: string
  detail: string
  values: number[]
  secondary: number[]
  srLabel: string
}>) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="font-medium text-gc-ink">{label}</span>
        <span className="text-gc-ink tabular-nums">{text}</span>
      </div>
      <Sparkline
        values={values}
        secondary={secondary}
        height={24}
        stretch
        className="stroke-[var(--brand)]"
        secondaryClassName="stroke-gc-bevel-light"
        label={srLabel}
      />
      <p className="truncate text-gc-ink-soft text-xs tabular-nums">{detail}</p>
    </div>
  )
}

function Fact({ k, v }: Readonly<{ k: string; v: string }>) {
  return (
    <div className="min-w-0">
      <dt className="text-gc-ink-soft">{k}</dt>
      <dd className="text-gc-ink tabular-nums">{v}</dd>
    </div>
  )
}
