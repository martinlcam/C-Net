/* The pieces the storage cards share: a white button on a grey card, a status chip, a meter. */

export const btn =
  "inline-flex h-9 items-center gap-2 rounded-lg bg-gc-paper px-3 text-gc-ink text-sm transition-colors duration-150 ease-snap hover:bg-gc-surface-hover disabled:pointer-events-none disabled:opacity-40"

export const field =
  "h-9 w-full rounded-lg bg-gc-paper px-3 text-gc-ink text-sm outline-none placeholder:text-gc-faint focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"

export type Tone = "ok" | "warn" | "fault" | "info" | "idle"

const CHIP: Record<Tone, { chip: string; dot: string }> = {
  ok: { chip: "bg-accent-green-20 text-accent-green-90", dot: "bg-accent-green-60" },
  warn: { chip: "bg-amber-100 text-amber-800", dot: "bg-amber-500" },
  fault: { chip: "bg-accent-red-20 text-accent-red-90", dot: "bg-accent-red-60" },
  info: { chip: "bg-secondary-blue-20 text-secondary-blue-90", dot: "bg-secondary-blue-60" },
  idle: { chip: "bg-gc-paper text-gc-faint", dot: "bg-gc-bevel-light" },
}

/** A small round status label with its lamp. */
export function Chip({ tone, children }: Readonly<{ tone: Tone; children: React.ReactNode }>) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] uppercase leading-none tracking-[0.08em] ${CHIP[tone].chip}`}
    >
      <span className={`size-1.5 rounded-full ${CHIP[tone].dot}`} aria-hidden="true" />
      {children}
    </span>
  )
}

const FILL: Record<Tone, string> = {
  ok: "bg-gc-heat-2",
  warn: "bg-amber-500",
  fault: "bg-accent-red-60",
  info: "bg-secondary-blue-60",
  idle: "bg-gc-bevel-light",
}

type MeterProps = {
  percent: number
  tone?: Tone
  /** The lit sticks breathe, for work that is still running. */
  busy?: boolean
}

const STICKS = Array.from({ length: 48 }, (_, i) => i)

/**
 * A level drawn as a row of sticks. Decoration only: the number it shows is always
 * written out beside it. Anything above zero lights at least one stick.
 */
export function Meter({ percent, tone = "ok", busy = false }: Readonly<MeterProps>) {
  const lit = percent > 0 ? Math.max(1, Math.round((percent / 100) * STICKS.length)) : 0
  return (
    <div className="flex h-4 gap-[2px]" aria-hidden="true">
      {STICKS.map((i) => (
        <span
          key={i}
          className={`flex-1 rounded-full ${
            i < lit ? `${FILL[tone]} ${busy ? "animate-pulse" : ""}` : "bg-gc-bevel-light"
          }`}
        />
      ))}
    </div>
  )
}
