/**
 * The SG300-28's CLI output, as sg300-poll.py hands it over, turned into the `switch` field of
 * the host frame. Pure: no I/O, so apps/api/features/switch-telemetry.feature can drive it.
 *
 * A poll holds only some commands (link state once a minute, the linked ports' counters every
 * 15 s), so each one is folded into the previous reading rather than replacing it.
 */

/** One poll line from sg300-poll.py: when it finished, and each command's output. */
export type SwitchPoll = { ts: number; out: Record<string, string> }

export type SwitchCounters = {
  inOctets: number
  outOctets: number
  inUnicast: number
  inMulticast: number
  inBroadcast: number
  outUnicast: number
  outMulticast: number
  outBroadcast: number
  /** Every receive and transmit error the port counts (FCS, alignment, symbol, late collisions...). */
  errors: number
  /** When these counters were read: the poll they came from, not the frame that carries them. */
  ts: number
}

export type SwitchPort = {
  port: string
  /** "1G-Copper", or "1G-Combo-C" for the ports that also take an SFP. */
  type: string
  up: boolean
  speedMbps: number | null
  duplex: "full" | "half" | null
  description: string
  counters: SwitchCounters | null
}

export type SwitchReading = {
  /** When the newest poll finished. */
  ts: number
  model: string
  name: string
  firmware: string | null
  uptimeSeconds: number | null
  cpu: { fiveSeconds: number; oneMinute: number; fiveMinutes: number } | null
  ports: SwitchPort[]
}

const STATUS = "show interfaces status"
const COUNTERS = "show interfaces counters "

/** Error lines that count towards a port's errors; collisions a full-duplex link cannot have are left out. */
const ERROR_LINES = new Set([
  "Alignment Errors",
  "FCS Errors",
  "SQE Test Errors",
  "Late Collisions",
  "Excessive Collisions",
  "Carrier Sense Errors",
  "Oversize Packets",
  "Internal MAC Rx Errors",
  "Symbol Errors",
])

function field(text: string | undefined, label: string): string | null {
  const line = text?.split("\n").find((l) => l.startsWith(label))
  return line ? line.slice(label.length).trim() : null
}

/** "00,05:17:46" (days,hour:min:sec) as seconds. */
export function parseUptime(text: string | null): number | null {
  const m = text?.match(/^(\d+),(\d+):(\d+):(\d+)$/)
  if (!m) return null
  const [days, hours, minutes, seconds] = m.slice(1).map(Number)
  return ((days * 24 + hours) * 60 + minutes) * 60 + seconds
}

export function parseCpu(text: string | undefined): SwitchReading["cpu"] {
  const m = text?.match(/five seconds: (\d+)%; one minute: (\d+)%; five minutes: (\d+)%/)
  if (!m) return null
  return { fiveSeconds: Number(m[1]), oneMinute: Number(m[2]), fiveMinutes: Number(m[3]) }
}

/** The port rows of `show interfaces status`; the port-channel table after them is skipped. */
export function parseStatus(text: string): Omit<SwitchPort, "description" | "counters">[] {
  const ports: Omit<SwitchPort, "description" | "counters">[] = []
  for (const line of text.split("\n")) {
    const cols = line.trim().split(/\s+/)
    if (!/^gi\d+$/.test(cols[0] ?? "")) continue
    const [port, type, duplex, speed] = cols
    const up = cols.includes("Up")
    ports.push({
      port,
      type,
      up,
      speedMbps: up && /^\d+$/.test(speed) ? Number(speed) : null,
      duplex: !up ? null : duplex === "Full" ? "full" : duplex === "Half" ? "half" : null,
    })
  }
  return ports
}

export function parseDescriptions(text: string | undefined): Map<string, string> {
  const out = new Map<string, string>()
  for (const line of text?.split("\n") ?? []) {
    const m = line.match(/^(gi\d+)\s+(.*)$/)
    if (m) out.set(m[1], m[2].trim())
  }
  return out
}

/** `show interfaces counters giN`: the in and out tables, then one line per error counter. */
export function parsePortCounters(text: string, ts: number): SwitchCounters | null {
  const rows = text
    .split("\n")
    .map((l) => l.trim().split(/\s+/))
    .filter((cols) => /^gi\d+$/.test(cols[0]) && cols.length === 5)
  if (rows.length < 2) return null
  const [inRow, outRow] = rows.map((cols) => cols.slice(1).map(Number))
  let errors = 0
  for (const line of text.split("\n")) {
    const m = line.match(/^([A-Za-z ]+): (\d+)$/)
    if (m && ERROR_LINES.has(m[1])) errors += Number(m[2])
  }
  return {
    inUnicast: inRow[0],
    inMulticast: inRow[1],
    inBroadcast: inRow[2],
    inOctets: inRow[3],
    outUnicast: outRow[0],
    outMulticast: outRow[1],
    outBroadcast: outRow[2],
    outOctets: outRow[3],
    errors,
    ts,
  }
}

/**
 * Fold one poll into the previous reading. Until a poll with link state has arrived there is
 * nothing to draw, so a counters-only poll on its own gives null.
 */
export function readSwitchPoll(prev: SwitchReading | null, poll: SwitchPoll): SwitchReading | null {
  const status = poll.out[STATUS]
  if (!prev && !status) return null
  const known = new Map((prev?.ports ?? []).map((p) => [p.port, p]))
  const descriptions = parseDescriptions(poll.out["show interfaces description"])
  const base: SwitchPort[] = status
    ? parseStatus(status).map((p) => ({
        ...p,
        description: descriptions.get(p.port) ?? known.get(p.port)?.description ?? "",
        counters: known.get(p.port)?.counters ?? null,
      }))
    : (prev?.ports ?? [])
  const ports = base.map((p) => {
    const text = poll.out[COUNTERS + p.port]
    const counters = text ? parsePortCounters(text, poll.ts) : null
    return counters ? { ...p, counters } : p
  })
  const system = poll.out["show system"]
  const description = field(system, "System Description:")
  return {
    ts: poll.ts,
    model: description?.split(/\s+/)[0] ?? prev?.model ?? "SG300",
    name: field(system, "System Name:") ?? prev?.name ?? "",
    firmware:
      field(poll.out["show version"], "SW version")?.split(/\s+/)[0] ?? prev?.firmware ?? null,
    uptimeSeconds:
      parseUptime(field(system, "System Up Time (days,hour:min:sec):")) ??
      (prev?.uptimeSeconds != null
        ? prev.uptimeSeconds + Math.round((poll.ts - prev.ts) / 1000)
        : null),
    cpu: parseCpu(poll.out["show cpu utilization"]) ?? prev?.cpu ?? null,
    ports,
  }
}
