"use client"

import type { BayInfo, BayLiveState } from "@cnet/engine"
import { type BayStatus, TONE_STYLES } from "./bay-status"

function shortSerial(serial?: string): string {
  if (!serial) return "—"
  return serial.length > 4 ? serial.slice(-4) : serial
}

function sizeLabel(bytes?: number): string {
  if (!bytes) return ""
  const tb = bytes / 1e12
  if (tb >= 1) return `${tb.toFixed(tb >= 10 ? 0 : 1)} TB`
  return `${Math.round(bytes / 1e9)} GB`
}

type BayProps = {
  bay: BayInfo
  status: BayStatus
  live?: BayLiveState
  selected?: boolean
  onSelect?: (bay: BayInfo) => void
}

/** One hot-swap drive caddie in the backplane grid. */
export function Bay({ bay, status, live, selected, onSelect }: Readonly<BayProps>) {
  const tone = TONE_STYLES[status.tone]
  const standby = live?.spin === "standby"

  return (
    <button
      type="button"
      disabled={!onSelect}
      onClick={() => onSelect?.(bay)}
      aria-pressed={selected}
      aria-label={`Bay ${bay.bayIndex}: ${bay.occupied ? (bay.serial ?? "occupied") : "empty"}, ${status.label}`}
      className={[
        "relative flex h-24 min-w-0 flex-col justify-between rounded-lg p-2 text-left outline-offset-2 transition-shadow duration-150 ease-snap sm:p-2.5 sm:pl-6",
        tone.caddie,
        tone.text,
        onSelect ? "hover:shadow-[0_0_0_2px_var(--color-gc-bevel-light)]" : "",
        selected ? "outline outline-2 outline-gc-ink" : "",
      ].join(" ")}
    >
      {/* the caddie's vent grille, in the colour of its state */}
      {bay.occupied ? (
        <span
          className="absolute inset-y-2.5 left-2.5 hidden w-1.5 bg-[repeating-linear-gradient(to_bottom,currentColor_0_1px,transparent_1px_4px)] opacity-40 sm:block"
          aria-hidden="true"
        />
      ) : null}

      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] text-gc-faint">
          {String(bay.bayIndex).padStart(2, "0")}
        </span>
        <span className="flex items-center gap-1">
          {live?.ioActive ? (
            <span
              className="size-1.5 animate-ping rounded-full bg-accent-green-60"
              aria-hidden="true"
            />
          ) : null}
          <span className={`size-2 rounded-full ${tone.led}`} aria-hidden="true" />
        </span>
      </div>

      {bay.occupied ? (
        <div className={`min-w-0 leading-tight ${standby ? "opacity-60" : ""}`}>
          <div className="font-medium font-mono text-gc-ink text-sm">{shortSerial(bay.serial)}</div>
          <div className="truncate text-[11px]">{standby ? "Standby" : status.label}</div>
        </div>
      ) : (
        <div className="text-[11px]">Empty</div>
      )}

      <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-gc-faint">
        <span className="hidden truncate sm:inline">{bay.pool ?? ""}</span>
        <span className="whitespace-nowrap">{sizeLabel(bay.sizeBytes)}</span>
      </div>
    </button>
  )
}
