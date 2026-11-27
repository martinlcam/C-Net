"use client"

import { ChevronDown } from "lucide-react"
import { useState } from "react"
import type { Season } from "@/lib/media-api"
import { cn } from "@/lib/utils"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/stories/dropdown-menu/dropdown-menu"

const seasonLabel = (s: Season) => (s.seasonNumber === 0 ? "Specials" : `Season ${s.seasonNumber}`)

/**
 * Season chooser on the app's Radix dropdown. Escape closes just the menu: the event is
 * marked default-prevented so the dialog and player key handlers above leave it alone.
 */
export function SeasonPicker({
  seasons,
  value,
  onChange,
  tone = "light",
}: Readonly<{
  seasons: Season[]
  value: string | null
  onChange: (id: string) => void
  tone?: "light" | "dark"
}>) {
  const [open, setOpen] = useState(false)
  const current = seasons.find((s) => s.id === value)

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Select season"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm outline-none transition-colors duration-150 ease-snap",
            tone === "dark"
              ? "border-gc-paper/20 bg-gc-ink text-gc-paper hover:bg-gc-ink-soft focus-visible:border-gc-paper/50"
              : "border-gc-surface-hover bg-gc-paper text-gc-ink hover:bg-gc-surface focus-visible:border-gc-faint"
          )}
        >
          {current ? seasonLabel(current) : "Season"}
          <ChevronDown
            className={cn(
              "h-4 w-4 opacity-60 transition-transform duration-150 ease-snap",
              open && "rotate-180"
            )}
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-40"
        onEscapeKeyDown={(e) => {
          e.preventDefault()
          setOpen(false)
        }}
      >
        <DropdownMenuRadioGroup value={value ?? ""} onValueChange={onChange}>
          {seasons.map((s) => (
            <DropdownMenuRadioItem key={s.id} value={s.id}>
              {seasonLabel(s)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
