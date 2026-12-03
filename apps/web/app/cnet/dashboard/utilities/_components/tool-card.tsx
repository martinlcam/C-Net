"use client"

import { motion } from "framer-motion"
import { Check, Copy, type LucideIcon } from "lucide-react"
import { type ReactNode, useId, useState } from "react"
import { card, SNAP } from "../../_components/dash-page"

export const field =
  "h-11 w-full rounded-lg border border-transparent bg-gc-paper px-4 text-gc-ink text-sm outline-none transition-[border-color,box-shadow] duration-150 ease-snap placeholder:text-gc-faint focus:border-gc-surface-hover focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"

type ToolCardProps = {
  icon: LucideIcon
  /** Background and text colour of the icon tile, e.g. "bg-gc-blue/25 text-gc-blue". */
  tint: string
  title: string
  blurb: string
  children: ReactNode
}

export function ToolCard({ icon: Icon, tint, title, blurb, children }: Readonly<ToolCardProps>) {
  return (
    <section className={`${card} p-6`}>
      <div className="mb-4 flex items-center gap-3">
        <div className={`flex size-10 flex-none items-center justify-center rounded-lg ${tint}`}>
          {/* the palette is bright; the icon is the same hue taken darker so it reads on its tile */}
          <Icon className="size-5 brightness-[0.6] saturate-150" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-semibold text-gc-ink">{title}</h2>
          <p className="text-gc-faint text-sm">{blurb}</p>
        </div>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  )
}

type FileDropProps = {
  accept?: string
  onFile: (file: File) => void
  children: ReactNode
}

/** A dashed box that takes one file, dropped or picked. */
export function FileDrop({ accept, onFile, children }: Readonly<FileDropProps>) {
  const [over, setOver] = useState(false)
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const file = e.dataTransfer.files[0]
        if (file) onFile(file)
      }}
      className={`flex min-h-28 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-4 text-center text-gc-faint text-sm transition-colors duration-150 ease-snap focus-within:border-gc-blue ${
        over ? "border-gc-blue bg-gc-blue/5" : "border-gc-surface-hover bg-gc-paper"
      }`}
    >
      <input
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onFile(file)
          // so picking the same file again still fires
          e.target.value = ""
        }}
      />
      {children}
    </label>
  )
}

type SegmentedProps<T extends string> = {
  label: string
  options: { id: T; label: string; icon?: LucideIcon }[]
  value: T
  onChange: (id: T) => void
  className?: string
}

/** A small either-or switch; the thumb slides to the chosen option. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className = "",
}: Readonly<SegmentedProps<T>>) {
  const group = useId()
  return (
    <fieldset className={`inline-flex rounded-lg bg-gc-paper p-1 ${className}`}>
      <legend className="sr-only">{label}</legend>
      {options.map(({ id, label: text, icon: Icon }) => {
        const active = id === value
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={`relative h-9 rounded-md px-4 text-sm transition-colors duration-150 ease-snap ${
              active ? "text-gc-ink" : "text-gc-faint hover:text-gc-ink"
            }`}
          >
            {active && (
              <motion.span
                layoutId={group}
                className="absolute inset-0 rounded-md bg-gc-surface shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                transition={{ duration: 0.2, ease: SNAP }}
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {Icon && <Icon className="size-3.5" aria-hidden="true" />}
              {text}
            </span>
          </button>
        )
      })}
    </fieldset>
  )
}

/** A value in mono that copies itself when pressed. */
export function CopyChip({ value }: Readonly<{ value: string }>) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${value}`}
      className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-gc-paper px-3 py-1.5 text-left font-mono text-gc-ink text-xs transition-colors duration-150 ease-snap hover:bg-gc-surface-hover"
    >
      <span className="break-all">{value}</span>
      {copied ? (
        <Check className="size-3 flex-none text-gc-green" aria-hidden="true" />
      ) : (
        <Copy className="size-3 flex-none text-gc-faint" aria-hidden="true" />
      )}
    </button>
  )
}
