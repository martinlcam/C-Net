import { readdirSync, readFileSync, realpathSync } from "node:fs"
import type { SpinState } from "@cnet/engine"
import { exec } from "./exec"

/** Resolve a drive serial to its current /dev/sdX via /dev/disk/by-id. */
export function devForSerial(serial: string): string | undefined {
  try {
    const dir = "/dev/disk/by-id"
    const entry = readdirSync(dir).find(
      (n) => n.startsWith("ata-") && n.endsWith(`_${serial}`) && !n.includes("-part")
    )
    if (!entry) return undefined
    return realpathSync(`${dir}/${entry}`) // -> /dev/sdX
  } catch {
    return undefined
  }
}

/** Resolve a stable port (by-path) to the drive currently in it. */
export function resolveByPath(byPath: string): { devPath: string; dev: string } | undefined {
  try {
    const devPath = realpathSync(`/dev/disk/by-path/${byPath}`) // -> /dev/sdX
    return { devPath, dev: devPath.replace("/dev/", "") }
  } catch {
    return undefined
  }
}

/** Map of devName ("sda") -> serial, reverse-resolved from /dev/disk/by-id. */
export function devToSerialMap(): Map<string, string> {
  const m = new Map<string, string>()
  try {
    const dir = "/dev/disk/by-id"
    for (const n of readdirSync(dir)) {
      if (!n.startsWith("ata-") || n.includes("-part")) continue
      const i = n.lastIndexOf("_")
      if (i < 0) continue
      try {
        const dev = realpathSync(`${dir}/${n}`).replace("/dev/", "")
        m.set(dev, n.slice(i + 1))
      } catch {
        /* dangling link */
      }
    }
  } catch {
    /* by-id unreadable */
  }
  return m
}

/** The by-path a /dev/sdX is reachable through (for ledCapable checks). */
export function byPathForDev(dev: string): string | undefined {
  try {
    const dir = "/dev/disk/by-path"
    for (const n of readdirSync(dir)) {
      if (n.includes("-part")) continue
      try {
        if (realpathSync(`${dir}/${n}`).endsWith(`/${dev}`)) return n
      } catch {
        /* dangling */
      }
    }
  } catch {
    /* unreadable */
  }
  return undefined
}

/** Map of devName ("sda") -> cumulative completed IOs (reads+writes). */
export function readDiskstats(): Map<string, number> {
  const out = new Map<string, number>()
  try {
    const text = readFileSync("/proc/diskstats", "utf8")
    for (const line of text.split("\n")) {
      const f = line.trim().split(/\s+/)
      if (f.length < 8) continue
      const name = f[2]
      // Whole disks only (sd[a-z]); skip partitions like sda1.
      if (!/^sd[a-z]+$/.test(name)) continue
      const reads = Number.parseInt(f[3], 10) || 0
      const writes = Number.parseInt(f[7], 10) || 0
      out.set(name, reads + writes)
    }
  } catch {
    // /proc/diskstats unreadable — leave empty
  }
  return out
}

/**
 * Spin state via `smartctl -n standby`. `hdparm -C` reports "unknown" through the
 * mpt3sas HBA on this box, but smartctl prints the ATA power mode reliably. The
 * `-n standby` guard makes smartctl exit WITHOUT waking a drive that's spun down,
 * so it's safe to poll. Modes: ACTIVE/IDLE_* = spinning; STANDBY/SLEEP = spun down.
 */
export async function spinState(devPath: string): Promise<SpinState> {
  // A failing drive can hold smartctl in the kernel for minutes. Asking again every tick
  // would pile up stuck processes, so a drive that has not answered is left alone a while.
  if (probing.has(devPath)) return "unknown"
  probing.add(devPath)
  const r = await exec("smartctl", ["-n", "standby", "-i", devPath], 6000)
  if (r.timedOut) {
    setTimeout(() => probing.delete(devPath), STUCK_PROBE_RETRY_MS)
    return "unknown"
  }
  probing.delete(devPath)
  const text = r.out.toLowerCase()
  if (/standby|sleep/.test(text)) return "standby"
  if (/active|idle/.test(text)) return "active"
  return "unknown"
}

const probing = new Set<string>()
const STUCK_PROBE_RETRY_MS = 5 * 60_000

export interface ResilverInfo {
  pool: string
  percent: number
}

/**
 * Parse `zpool status` for any pool currently resilvering. ZFS prints a multi-line
 * scan block; we track the current pool and look for "resilver in progress" + "% done".
 */
export async function resilverStatus(): Promise<ResilverInfo | undefined> {
  const r = await exec("zpool", ["status"], 8000)
  let currentPool = ""
  let inResilver = false
  for (const raw of r.out.split("\n")) {
    const line = raw.trim()
    const poolMatch = line.match(/^pool:\s+(\S+)/)
    if (poolMatch) {
      currentPool = poolMatch[1]
      inResilver = false
      continue
    }
    if (/resilver in progress/i.test(line)) inResilver = true
    if (inResilver) {
      const pct = line.match(/([\d.]+)%\s*done/i)
      if (pct) return { pool: currentPool, percent: Number.parseFloat(pct[1]) }
    }
  }
  return undefined
}
