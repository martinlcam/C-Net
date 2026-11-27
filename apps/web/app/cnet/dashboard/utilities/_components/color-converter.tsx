"use client"

import { Pipette } from "lucide-react"
import { useState } from "react"
import { CopyChip, field, ToolCard } from "./tool-card"

// The browser already parses every CSS colour; a canvas hands it back as #rrggbb.
function toHex(input: string): string | null {
  if (!CSS.supports("color", input)) return null
  const ctx = document.createElement("canvas").getContext("2d")
  if (!ctx) return null
  ctx.fillStyle = input
  // see-through and wide-gamut colours do not come back as plain hex
  return /^#[0-9a-f]{6}$/.test(ctx.fillStyle) ? ctx.fillStyle : null
}

function rgbOf(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}

function hslOf([r, g, b]: [number, number, number]): [number, number, number] {
  const max = Math.max(r, g, b) / 255
  const min = Math.min(r, g, b) / 255
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return [0, 0, Math.round(l * 100)]
  const s = d / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (max === r / 255) h = ((g - b) / 255 / d) % 6
  else if (max === g / 255) h = (b - r) / 255 / d + 2
  else h = (r - g) / 255 / d + 4
  return [Math.round((h * 60 + 360) % 360), Math.round(s * 100), Math.round(l * 100)]
}

export function ColorConverter() {
  const [text, setText] = useState("#6ecbf5")
  // the last colour that parsed; the chips keep showing it while the field is mid-edit
  const [hex, setHex] = useState("#6ecbf5")
  const [bad, setBad] = useState(false)

  const type = (value: string) => {
    setText(value)
    const parsed = toHex(value.trim())
    setBad(value.trim() !== "" && !parsed)
    if (parsed) setHex(parsed)
  }

  const rgb = rgbOf(hex)
  const [h, s, l] = hslOf(rgb)

  return (
    <ToolCard
      icon={Pipette}
      tint="bg-gc-green/10 text-gc-green"
      title="Color Converter"
      blurb="Pick a color, or type one in any CSS form"
    >
      <div className="flex items-center gap-3">
        <input
          type="color"
          aria-label="Pick a color"
          value={hex}
          onChange={(e) => type(e.target.value)}
          className="h-11 w-14 flex-none cursor-pointer rounded-lg bg-transparent"
        />
        <input
          type="text"
          aria-label="Color"
          aria-invalid={bad}
          value={text}
          onChange={(e) => type(e.target.value)}
          placeholder="#6ecbf5, rgb(110 203 245), teal..."
          className={`${field} font-mono`}
        />
      </div>
      {bad && (
        <p role="alert" className="text-accent-red-80 text-sm">
          That is not an opaque sRGB color.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <CopyChip value={hex} />
        <CopyChip value={`rgb(${rgb.join(", ")})`} />
        <CopyChip value={`hsl(${h}, ${s}%, ${l}%)`} />
      </div>
    </ToolCard>
  )
}
