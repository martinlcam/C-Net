import type { BayInfo, BayLiveState, PoolStatus } from "@cnet/engine"

export type BayTone =
  | "empty"
  | "offline"
  | "ok"
  | "warn"
  | "fault"
  | "resilver"
  | "locate"
  | "standby"

export interface BayStatus {
  tone: BayTone
  label: string
}

/**
 * Derive a single display status for a bay from its identity, ZFS vdev state,
 * the owning pool's scan state, and live spin/locate. Pending-sector / temperature
 * warnings come from per-drive SMART (shown in the drive detail), not here.
 */
export function deriveBayStatus(bay: BayInfo, pool?: PoolStatus, live?: BayLiveState): BayStatus {
  if (live?.locate) return { tone: "locate", label: "Locating" }
  if (!bay.occupied) return { tone: "empty", label: "Empty" }
  if (bay.retired) {
    // The agent only reports drives the host can see, so hearing about a retired one
    // means it is attached after all (a reboot brings detached drives back).
    if (!live) return { tone: "offline", label: "Powered down" }
    const spin = live.spin === "standby" ? "spun down" : "still spinning"
    return { tone: "offline", label: `Retired · ${live.spin === "unknown" ? "attached" : spin}` }
  }
  if (bay.offline) return { tone: "offline", label: "Offline · no link" }

  const z = bay.zfsState
  if (bay.smartHealth === "FAILED" || z === "FAULTED" || z === "DEGRADED" || z === "UNAVAIL") {
    return { tone: "fault", label: z ?? "SMART failed" }
  }
  if (pool?.scan.inProgress && pool.scan.kind === "resilver") {
    return { tone: "resilver", label: "Resilvering" }
  }
  // Spun down (parked) — healthy but idle. Shown yellow.
  if (live?.spin === "standby") return { tone: "standby", label: "Standby (spun down)" }

  const errs =
    (bay.zfsErrors?.read ?? 0) + (bay.zfsErrors?.write ?? 0) + (bay.zfsErrors?.cksum ?? 0)
  if (errs > 0) return { tone: "warn", label: "ZFS errors" }

  return { tone: "ok", label: z ?? "Online" }
}

/* Healthy drives stay plain white so anything that is not healthy is what stands out. */
export const TONE_STYLES: Record<BayTone, { caddie: string; led: string; text: string }> = {
  empty: {
    caddie: "border border-gc-bevel-light border-dashed",
    led: "bg-gc-bevel-light",
    text: "text-gc-faint",
  },
  // Seated but dark: powered down on purpose, or not linking.
  offline: {
    caddie: "bg-amber-50",
    led: "bg-amber-500",
    text: "text-amber-800",
  },
  ok: {
    caddie: "bg-gc-paper",
    led: "bg-accent-green-60",
    text: "text-gc-faint",
  },
  warn: {
    caddie: "bg-amber-50 ring-1 ring-amber-400 ring-inset",
    led: "bg-amber-500 animate-pulse",
    text: "text-amber-800",
  },
  fault: {
    caddie: "bg-accent-red-10 ring-1 ring-accent-red-50 ring-inset",
    led: "bg-accent-red-60 animate-pulse",
    text: "text-accent-red-80",
  },
  resilver: {
    caddie: "bg-secondary-blue-10 ring-1 ring-secondary-blue-40 ring-inset",
    led: "bg-secondary-blue-60 animate-pulse",
    text: "text-secondary-blue-80",
  },
  // Spun down: healthy, just parked, so it is calm (no pulse).
  standby: {
    caddie: "bg-gc-paper",
    led: "bg-amber-400",
    text: "text-amber-700",
  },
  // Hardware renders ledctl locate as a fast RED blink on this SGPIO backplane.
  locate: {
    caddie: "bg-accent-red-10 ring-2 ring-accent-red-60 ring-inset",
    led: "bg-accent-red-60 animate-ping",
    text: "text-accent-red-80",
  },
}
