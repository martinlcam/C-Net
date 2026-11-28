"use client"

import type { BayLiveState } from "@cnet/engine"
import { useEffect, useRef, useState } from "react"

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"

export interface BayLive {
  bySerial: Map<string, BayLiveState>
  resilver?: { pool: string; percent: number }
  connected: boolean
  /** The socket is open but the agent has stopped sending frames. */
  silent: boolean
}

// The agent sends a frame every second; this many missed means it has stalled.
const SILENT_AFTER_MS = 6000

/**
 * Subscribes to the realtime /bay/live WS for per-bay blink/spin/resilver. The
 * key comes from the superuser-only /proxmox/storage/live-token endpoint, so a
 * non-admin browser can never open the stream. Reconnects on drop.
 */
export function useBayLive(): BayLive {
  const [state, setState] = useState<BayLive>({
    bySerial: new Map(),
    connected: false,
    silent: false,
  })
  const lastFrame = useRef(0)

  useEffect(() => {
    const wsBase = process.env.NEXT_PUBLIC_REALTIME_WS_URL
    if (!wsBase) return

    let ws: WebSocket | null = null
    let cancelled = false
    let retry: ReturnType<typeof setTimeout>

    async function connect() {
      try {
        const res = await fetch(`${API_BASE}/proxmox/storage/live-token`, {
          credentials: "include",
        })
        if (!res.ok) throw new Error("no live token")
        const { data } = await res.json()
        if (cancelled) return

        ws = new WebSocket(`${wsBase}/bay/live?token=${encodeURIComponent(data.token)}`)
        ws.onmessage = (e) => {
          let f: { t?: string; bays?: BayLiveState[]; resilver?: BayLive["resilver"] }
          try {
            f = JSON.parse(e.data as string)
          } catch {
            return
          }
          if (f.t !== "bay" || !Array.isArray(f.bays)) return
          const m = new Map<string, BayLiveState>()
          for (const b of f.bays) m.set(b.serial, b)
          lastFrame.current = Date.now()
          setState({ bySerial: m, resilver: f.resilver, connected: true, silent: false })
        }
        ws.onopen = () => {
          lastFrame.current = Date.now()
        }
        ws.onclose = () => {
          setState((s) => ({ ...s, connected: false, silent: false }))
          if (!cancelled) retry = setTimeout(connect, 3000)
        }
        ws.onerror = () => ws?.close()
      } catch {
        if (!cancelled) retry = setTimeout(connect, 5000)
      }
    }

    void connect()
    const watch = setInterval(() => {
      const quiet = lastFrame.current > 0 && Date.now() - lastFrame.current > SILENT_AFTER_MS
      setState((s) => (s.connected && s.silent !== quiet ? { ...s, silent: quiet } : s))
    }, 2000)
    return () => {
      cancelled = true
      clearTimeout(retry)
      clearInterval(watch)
      ws?.close()
    }
  }, [])

  return state
}
