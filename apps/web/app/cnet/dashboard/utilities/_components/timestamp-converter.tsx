"use client"

import { Clock } from "lucide-react"
import { useState } from "react"
import { Button } from "@/stories/button/button"
import { caption } from "../../_components/dash-page"
import { CopyChip, field, ToolCard } from "./tool-card"

// A bare number is Unix time: seconds, or milliseconds once it is too big to be seconds.
function parse(text: string): Date | null {
  const value = text.trim()
  if (!value) return null
  const number = Number(value)
  const date = Number.isNaN(number)
    ? new Date(value)
    : new Date(Math.abs(number) < 1e11 ? number * 1000 : number)
  return Number.isNaN(date.getTime()) ? null : date
}

export function TimestampConverter() {
  const [text, setText] = useState("")
  const date = parse(text)

  const rows: [string, string][] = date
    ? [
        ["Unix seconds", String(Math.floor(date.getTime() / 1000))],
        ["Unix milliseconds", String(date.getTime())],
        ["UTC", date.toISOString()],
        ["Local", date.toLocaleString(undefined, { dateStyle: "full", timeStyle: "long" })],
      ]
    : []

  return (
    <ToolCard
      icon={Clock}
      tint="bg-gc-blue/25 text-gc-blue"
      title="Timestamp Converter"
      blurb="Unix time to a date, or a date to Unix time"
    >
      <div className="flex gap-3">
        <input
          type="text"
          aria-label="Timestamp or date"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="1700000000 or 2026-11-27 14:30"
          className={`${field} font-mono`}
        />
        <Button variant="ghost" onClick={() => setText(String(Math.floor(Date.now() / 1000)))}>
          Now
        </Button>
      </div>
      {text.trim() && !date && (
        <p role="alert" className="text-accent-red-80 text-sm">
          That is not a time I can read.
        </p>
      )}
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-wrap items-center justify-between gap-2">
          <span className={caption}>{label}</span>
          <CopyChip value={value} />
        </div>
      ))}
    </ToolCard>
  )
}
