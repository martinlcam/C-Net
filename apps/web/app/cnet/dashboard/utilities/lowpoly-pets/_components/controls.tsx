"use client"

import * as Collapsible from "@radix-ui/react-collapsible"
import * as Slider from "@radix-ui/react-slider"
import * as Tooltip from "@radix-ui/react-tooltip"
import { ChevronDown, type LucideIcon } from "lucide-react"
import { type ReactNode, useState } from "react"
import { btn, btnOn } from "./styles"

export { btn, btnOn }

/** A titled block of the side panels that folds away, like the original's sections. */
export function Section({
  title,
  children,
  defaultOpen = true,
}: Readonly<{ title: string; children: ReactNode; defaultOpen?: boolean }>) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className="rounded-lg bg-gc-surface">
      <Collapsible.Trigger className="flex w-full items-center justify-between rounded-lg px-4 py-3 text-left font-semibold text-gc-ink text-sm outline-none focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]">
        {title}
        <ChevronDown
          className={`size-4 text-gc-faint transition-transform duration-200 ease-snap ${open ? "" : "-rotate-90"}`}
          aria-hidden="true"
        />
      </Collapsible.Trigger>
      <Collapsible.Content className="lp-collapsible">
        <div className="space-y-3 px-4 pb-4">{children}</div>
      </Collapsible.Content>
    </Collapsible.Root>
  )
}

type SliderRowProps = {
  label: string
  value: number
  min: number
  max: number
  step: number
  format: (v: number) => string
  onChange: (v: number) => void
  disabled?: boolean
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  disabled,
}: Readonly<SliderRowProps>) {
  return (
    <div className={disabled ? "opacity-40" : ""}>
      <div className="mb-1.5 flex items-baseline justify-between text-gc-ink text-sm">
        <span>{label}</span>
        <span className="font-mono text-gc-faint text-xs">{format(value)}</span>
      </div>
      <Slider.Root
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={([v]) => onChange(v)}
        className="relative flex h-5 w-full touch-none select-none items-center"
      >
        <Slider.Track className="relative h-1 grow rounded-full bg-gc-surface-hover">
          <Slider.Range className="absolute h-full rounded-full bg-gc-ink" />
        </Slider.Track>
        <Slider.Thumb
          aria-label={label}
          className="block size-4 rounded-full bg-gc-paper shadow-[0_1px_3px_rgb(0_0_0/0.25)] outline-none transition-shadow duration-150 ease-snap hover:shadow-[0_0_0_4px_var(--color-gc-surface-hover)] focus-visible:shadow-[0_0_0_4px_var(--color-gc-blue)]"
        />
      </Slider.Root>
    </div>
  )
}

/** An icon-only button with its name in a tooltip. */
export function IconButton({
  icon: Icon,
  label,
  onClick,
  active,
  disabled,
}: Readonly<{
  icon: LucideIcon
  label: string
  onClick: () => void
  active?: boolean
  disabled?: boolean
}>) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={active}
          onClick={onClick}
          disabled={disabled}
          className={`${active ? btnOn : btn} w-9 justify-center px-0`}
        >
          <Icon className="size-4" aria-hidden="true" />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          sideOffset={6}
          className="lp-tip z-50 rounded-lg bg-gc-ink px-2.5 py-1.5 text-gc-paper text-xs"
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** A labelled button that stays pressed while its tool is on. */
export function ToolButton({
  icon: Icon,
  label,
  onClick,
  active,
  title,
}: Readonly<{
  icon: LucideIcon
  label: string
  onClick: () => void
  active?: boolean
  title?: string
}>) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      onClick={onClick}
      className={active ? btnOn : btn}
    >
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </button>
  )
}

export type Swatch = { value: string; title: string; style?: string }

/** Round colour chips plus a free colour picker. */
export function Swatches({
  swatches,
  value,
  onPick,
  pickerValue,
  pickerLabel,
}: Readonly<{
  swatches: Swatch[]
  value: string | null
  onPick: (value: string) => void
  pickerValue: string
  pickerLabel: string
}>) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {swatches.map((s) => (
        <button
          key={s.value}
          type="button"
          title={s.title}
          aria-label={s.title}
          aria-pressed={value === s.value}
          onClick={() => onPick(s.value)}
          style={{ background: s.style ?? s.value }}
          className={`size-7 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)] transition-shadow duration-150 ease-snap ${
            value === s.value ? "outline-2 outline-gc-ink outline-offset-2" : ""
          }`}
        />
      ))}
      <label
        title={pickerLabel}
        className="relative size-7 cursor-pointer overflow-hidden rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]"
        style={{
          background:
            "conic-gradient(#f43f5e, #f59e0b, #84cc16, #06b6d4, #6366f1, #d946ef, #f43f5e)",
        }}
      >
        <span className="sr-only">{pickerLabel}</span>
        <input
          type="color"
          value={pickerValue}
          onChange={(e) => onPick(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
    </div>
  )
}

export function Note({ children }: Readonly<{ children: ReactNode }>) {
  return <p className="text-gc-faint text-xs leading-relaxed">{children}</p>
}
