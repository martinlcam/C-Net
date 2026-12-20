import { PARAMS, type ParamValues } from "./dsp/params"
import { type Pattern, parsePattern } from "./sequencer"

const KEY = "delay-lama:v1"

export type Saved = { pattern: Pattern; params: ParamValues }

export function saveToStorage(saved: Saved): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved))
    return true
  } catch {
    return false // storage full or blocked
  }
}

export function loadFromStorage(defaults: ParamValues): Saved | null {
  try {
    const text = localStorage.getItem(KEY)
    if (!text) return null
    const raw = JSON.parse(text) as { pattern?: unknown; params?: Record<string, unknown> }
    const pattern = parsePattern(raw.pattern)
    if (!pattern) return null
    const params = { ...defaults }
    for (const p of PARAMS) {
      const v = raw.params?.[p.id]
      if (typeof v === "number" && Number.isFinite(v)) params[p.id] = Math.min(1, Math.max(0, v))
    }
    return { pattern, params }
  } catch {
    return null
  }
}
