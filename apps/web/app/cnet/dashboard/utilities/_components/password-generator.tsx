"use client"

import { Check, Copy, KeyRound, RefreshCw } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

const LOWER = "abcdefghijklmnopqrstuvwxyz"
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
const DIGITS = "0123456789"
const SYMBOLS = "!@#$%^&*()-_=+[]{}|;:,.<>?"

function generate(length: number, useSymbols: boolean, useNumbers: boolean): string {
  let chars = LOWER + UPPER
  if (useNumbers) chars += DIGITS
  if (useSymbols) chars += SYMBOLS
  const arr = new Uint32Array(length)
  crypto.getRandomValues(arr)
  return Array.from(arr, (n) => chars[n % chars.length]).join("")
}

export function PasswordGenerator() {
  const [length, setLength] = useState(20)
  const [symbols, setSymbols] = useState(true)
  const [numbers, setNumbers] = useState(true)
  const [password, setPassword] = useState("")
  const [copied, setCopied] = useState(false)

  const regen = useCallback(() => {
    setPassword(generate(length, symbols, numbers))
    setCopied(false)
  }, [length, symbols, numbers])

  useEffect(() => {
    regen()
  }, [regen])

  const copy = useCallback(async () => {
    await navigator.clipboard.writeText(password)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }, [password])

  return (
    <div className="rounded-lg bg-gc-surface p-6">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gc-green/10">
          <KeyRound className="h-5 w-5 text-gc-green" />
        </div>
        <div>
          <h3 className="font-semibold text-gc-ink">Password Generator</h3>
          <p className="text-gc-faint text-sm">Generate secure random passwords</p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <div className="flex-1 rounded-lg bg-gc-paper px-4 py-3 font-mono text-gc-ink text-sm break-all select-all">
            {password}
          </div>
          <button
            type="button"
            onClick={copy}
            className="rounded-lg p-2.5 text-gc-faint transition-colors duration-150 ease-snap hover:bg-gc-paper hover:text-gc-ink"
            title="Copy"
          >
            {copied ? <Check className="h-4 w-4 text-gc-green" /> : <Copy className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={regen}
            className="rounded-lg p-2.5 text-gc-faint transition-colors duration-150 ease-snap hover:bg-gc-paper hover:text-gc-ink"
            title="Regenerate"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <label className="flex items-center gap-2 text-gc-ink text-sm">
            Length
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
          <Toggle label="Symbols" checked={symbols} onChange={setSymbols} />
          <Toggle label="Numbers" checked={numbers} onChange={setNumbers} />
        </div>
      </div>
    </div>
  )
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-gc-ink text-sm">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 rounded-full transition-colors duration-150 ease-snap ${checked ? "bg-gc-ink" : "bg-gc-surface-hover"}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform duration-150 ease-snap ${checked ? "translate-x-4" : ""}`}
        />
      </button>
      {label}
    </label>
  )
}
