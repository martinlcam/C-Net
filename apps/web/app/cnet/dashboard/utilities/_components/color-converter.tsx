"use client"

import { Check, Copy, Pipette } from "lucide-react"
import { useCallback, useMemo, useState } from "react"

type Rgb = { r: number; g: number; b: number }
type Hsl = { h: number; s: number; l: number }

function hexToRgb(hex: string): Rgb | null {
  const m = hex.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
  if (!m) return null
  return {
    r: Number.parseInt(m[1], 16),
    g: Number.parseInt(m[2], 16),
    b: Number.parseInt(m[3], 16),
  }
}

function rgbToHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`
}

function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 100) }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
  else if (max === gn) h = ((bn - rn) / d + 2) / 6
  else h = ((rn - gn) / d + 4) / 6
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) }
}

function hslToRgb({ h, s, l }: Hsl): Rgb {
  const sn = s / 100
  const ln = l / 100
  if (sn === 0) {
    const v = Math.round(ln * 255)
    return { r: v, g: v, b: v }
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    const tt = t < 0 ? t + 1 : t > 1 ? t - 1 : t
    if (tt < 1 / 6) return p + (q - p) * 6 * tt
    if (tt < 1 / 2) return q
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
    return p
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn
  const p = 2 * ln - q
  const hn = h / 360
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  }
}

function CopyChip({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  const copy = useCallback(async () => {
    await navigator.clipboard.writeText(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }, [value])
  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex items-center gap-1.5 rounded-md bg-gc-paper px-3 py-1.5 font-mono text-gc-ink text-xs transition-colors duration-150 ease-snap hover:bg-gc-surface-hover"
    >
      {value}
      {copied ? (
        <Check className="h-3 w-3 text-gc-green" />
      ) : (
        <Copy className="h-3 w-3 text-gc-faint" />
      )}
    </button>
  )
}

export function ColorConverter() {
  const [hex, setHex] = useState("#6ECBF5")

  const rgb = useMemo(() => hexToRgb(hex), [hex])
  const hsl = useMemo(() => (rgb ? rgbToHsl(rgb) : null), [rgb])

  const handleColorInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setHex(e.target.value)
  }, [])

  const handleTextInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    let v = e.target.value
    if (!v.startsWith("#")) v = `#${v}`
    setHex(v)
  }, [])

  const handleRgbChange = useCallback((channel: "r" | "g" | "b", value: number) => {
    setHex((prev) => {
      const current = hexToRgb(prev) ?? { r: 0, g: 0, b: 0 }
      return rgbToHex({ ...current, [channel]: Math.min(255, Math.max(0, value)) })
    })
  }, [])

  const handleHslChange = useCallback((channel: "h" | "s" | "l", value: number) => {
    setHex((prev) => {
      const currentRgb = hexToRgb(prev) ?? { r: 0, g: 0, b: 0 }
      const currentHsl = rgbToHsl(currentRgb)
      const newHsl = { ...currentHsl, [channel]: value }
      return rgbToHex(hslToRgb(newHsl))
    })
  }, [])

  const hexStr = rgb ? rgbToHex(rgb) : hex
  const rgbStr = rgb ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : ""
  const hslStr = hsl ? `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)` : ""

  return (
    <div className="rounded-lg bg-gc-surface p-6">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gc-violet/10">
          <Pipette className="h-5 w-5 text-gc-violet" />
        </div>
        <div>
          <h3 className="font-semibold text-gc-ink">Color Converter</h3>
          <p className="text-gc-faint text-sm">Convert between hex, RGB, and HSL</p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <input
            type="color"
            value={rgb ? rgbToHex(rgb) : "#000000"}
            onChange={handleColorInput}
            className="h-11 w-14 cursor-pointer rounded-lg border-0 bg-transparent p-0"
          />
          <input
            type="text"
            value={hex}
            onChange={handleTextInput}
            placeholder="#000000"
            className="h-11 min-w-0 flex-1 rounded-lg border border-transparent bg-gc-paper px-4 font-mono text-gc-ink text-sm outline-none transition-[border-color,box-shadow] duration-150 ease-snap placeholder:text-gc-faint focus:border-gc-surface-hover focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"
          />
          <div
            className="h-11 w-20 rounded-lg border border-gc-surface-hover"
            style={{ backgroundColor: rgb ? rgbToHex(rgb) : "#000" }}
          />
        </div>

        {rgb ? (
          <>
            <div className="grid grid-cols-3 gap-3">
              {(["r", "g", "b"] as const).map((ch) => (
                <label key={ch} className="space-y-1">
                  <span className="font-mono text-[11px] uppercase text-gc-faint">{ch}</span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={rgb[ch]}
                    onChange={(e) => handleRgbChange(ch, Number(e.target.value))}
                    className="h-9 w-full rounded-md bg-gc-paper px-3 font-mono text-gc-ink text-xs outline-none"
                  />
                </label>
              ))}
            </div>

            {hsl ? (
              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-mono text-[11px] uppercase text-gc-faint">h</span>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={hsl.h}
                    onChange={(e) => handleHslChange("h", Number(e.target.value))}
                    className="w-full accent-gc-ink"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[11px] uppercase text-gc-faint">s</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={hsl.s}
                    onChange={(e) => handleHslChange("s", Number(e.target.value))}
                    className="w-full accent-gc-ink"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[11px] uppercase text-gc-faint">l</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={hsl.l}
                    onChange={(e) => handleHslChange("l", Number(e.target.value))}
                    className="w-full accent-gc-ink"
                  />
                </label>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <CopyChip value={hexStr} />
              <CopyChip value={rgbStr} />
              <CopyChip value={hslStr} />
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
