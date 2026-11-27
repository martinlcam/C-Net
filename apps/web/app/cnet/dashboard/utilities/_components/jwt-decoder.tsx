"use client"

import { KeySquare } from "lucide-react"
import { useMemo, useState } from "react"

function decodeJwt(token: string): { header: unknown; payload: unknown; expired: boolean } | null {
  try {
    const parts = token.trim().split(".")
    if (parts.length !== 3) return null
    const header = JSON.parse(atob(parts[0].replace(/-/g, "+").replace(/_/g, "/")))
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")))
    const expired = typeof payload.exp === "number" && payload.exp * 1000 < Date.now()
    return { header, payload, expired }
  } catch {
    return null
  }
}

function JsonBlock({ label, data, accent }: { label: string; data: unknown; accent?: string }) {
  return (
    <div>
      <p
        className={`mb-1 font-mono text-[11px] uppercase tracking-[0.08em] ${accent ?? "text-gc-faint"}`}
      >
        {label}
      </p>
      <pre className="overflow-x-auto rounded-md bg-gc-paper p-3 font-mono text-gc-ink text-xs leading-relaxed">
        {JSON.stringify(data, null, 2)}
      </pre>
    </div>
  )
}

export function JwtDecoder() {
  const [token, setToken] = useState("")
  const decoded = useMemo(() => (token.trim() ? decodeJwt(token) : null), [token])

  return (
    <div className="rounded-lg bg-gc-surface p-6">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10">
          <KeySquare className="h-5 w-5 text-amber-500" />
        </div>
        <div>
          <h3 className="font-semibold text-gc-ink">JWT Decoder</h3>
          <p className="text-gc-faint text-sm">Decode JWT tokens at a glance</p>
        </div>
      </div>

      <div className="space-y-4">
        <textarea
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Paste a JWT token"
          rows={3}
          className="w-full resize-none rounded-lg border border-transparent bg-gc-paper px-4 py-3 font-mono text-gc-ink text-sm outline-none transition-[border-color,box-shadow] duration-150 ease-snap placeholder:text-gc-faint focus:border-gc-surface-hover focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"
        />

        {token.trim() && !decoded ? (
          <p className="text-accent-red-80 text-sm">Not a valid JWT</p>
        ) : null}

        {decoded ? (
          <div className="space-y-3">
            <JsonBlock label="Header" data={decoded.header} />
            <JsonBlock label="Payload" data={decoded.payload} />
            {decoded.expired ? (
              <p className="rounded-lg bg-accent-red-10 px-3 py-2 text-accent-red-80 text-sm">
                This token is expired
              </p>
            ) : typeof (decoded.payload as Record<string, unknown>).exp === "number" ? (
              <p className="rounded-lg bg-gc-green/10 px-3 py-2 text-gc-green text-sm">
                Expires{" "}
                {new Date(
                  ((decoded.payload as Record<string, unknown>).exp as number) * 1000
                ).toLocaleString()}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
