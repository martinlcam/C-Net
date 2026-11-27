"use client"

import { KeyRound, RefreshCw } from "lucide-react"
import { useEffect, useState } from "react"
import { CopyChip, ToolCard } from "./tool-card"

const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
const DIGITS = "0123456789"
const SYMBOLS = "!@#$%^&*()-_=+[]{};:,.<>?"

function generate(length: number, symbols: boolean, numbers: boolean): string {
  const chars = LETTERS + (numbers ? DIGITS : "") + (symbols ? SYMBOLS : "")
  // values past the last whole multiple of the alphabet would favour its first characters
  const limit = 2 ** 32 - (2 ** 32 % chars.length)
  let out = ""
  while (out.length < length) {
    for (const n of crypto.getRandomValues(new Uint32Array(length))) {
      if (n < limit && out.length < length) out += chars[n % chars.length]
    }
  }
  return out
}

export function PasswordGenerator() {
  const [length, setLength] = useState(20)
  const [symbols, setSymbols] = useState(true)
  const [numbers, setNumbers] = useState(true)
  const [password, setPassword] = useState("")

  // in an effect, not the initial state: the server's render must not bake one in
  useEffect(() => setPassword(generate(length, symbols, numbers)), [length, symbols, numbers])

  return (
    <ToolCard
      icon={KeyRound}
      tint="bg-gc-green/25 text-gc-green"
      title="Password Generator"
      blurb="A random password, made in your browser"
    >
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">{password && <CopyChip value={password} />}</div>
        <button
          type="button"
          onClick={() => setPassword(generate(length, symbols, numbers))}
          aria-label="Another one"
          className="rounded-lg p-2.5 text-gc-faint transition-colors duration-150 ease-snap hover:bg-gc-paper hover:text-gc-ink"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-gc-ink text-sm">
        <label className="flex items-center gap-2">
          <span>Length</span>
          <input
            type="range"
            min={8}
            max={64}
            value={length}
            onChange={(e) => setLength(Number(e.target.value))}
            className="w-24 accent-gc-ink"
          />
          <span className="w-6 font-mono text-gc-faint text-xs">{length}</span>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={symbols}
            onChange={(e) => setSymbols(e.target.checked)}
            className="size-4 accent-gc-ink"
          />
          <span>Symbols</span>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={numbers}
            onChange={(e) => setNumbers(e.target.checked)}
            className="size-4 accent-gc-ink"
          />
          <span>Numbers</span>
        </label>
      </div>
    </ToolCard>
  )
}
