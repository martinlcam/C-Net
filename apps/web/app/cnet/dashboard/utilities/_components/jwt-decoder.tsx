"use client"

import { KeySquare } from "lucide-react"
import { useState } from "react"
import { caption } from "../../_components/dash-page"
import { field, ToolCard } from "./tool-card"

type Claims = Record<string, unknown>

// base64url to JSON; through TextDecoder because atob alone garbles non-ASCII claims
function part(segment: string): Claims {
  const binary = atob(segment.replace(/-/g, "+").replace(/_/g, "/"))
  const bytes = Uint8Array.from(binary, (char) => char.codePointAt(0) ?? 0)
  return JSON.parse(new TextDecoder().decode(bytes))
}

function decode(token: string): { header: Claims; payload: Claims } | null {
  const segments = token.trim().split(".")
  if (segments.length !== 3) return null
  try {
    return { header: part(segments[0]), payload: part(segments[1]) }
  } catch {
    return null
  }
}

function Json({ label, data }: Readonly<{ label: string; data: Claims }>) {
  return (
    <div>
      <p className={`${caption} mb-1`}>{label}</p>
      <pre className="overflow-x-auto rounded-lg bg-gc-paper p-3 font-mono text-gc-ink text-xs leading-relaxed">
        {JSON.stringify(data, null, 2)}
      </pre>
    </div>
  )
}

export function JwtDecoder() {
  const [token, setToken] = useState("")
  const decoded = decode(token)
  const exp = typeof decoded?.payload.exp === "number" ? decoded.payload.exp * 1000 : null

  return (
    <ToolCard
      icon={KeySquare}
      tint="bg-gc-violet/25 text-gc-violet"
      title="JWT Decoder"
      blurb="Read a token's header and claims; the signature is not checked"
    >
      <textarea
        aria-label="JWT"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="Paste a JWT"
        rows={3}
        className={`${field} h-auto resize-none py-3 font-mono`}
      />
      {token.trim() && !decoded && (
        <p role="alert" className="text-accent-red-80 text-sm">
          That is not a JWT.
        </p>
      )}
      {decoded && (
        <>
          <Json label="Header" data={decoded.header} />
          <Json label="Payload" data={decoded.payload} />
          {exp !== null && (
            <p
              className={`rounded-lg px-3 py-2 text-sm ${
                exp < Date.now()
                  ? "bg-accent-red-10 text-accent-red-80"
                  : "bg-gc-green/10 text-gc-green"
              }`}
            >
              {exp < Date.now() ? "Expired" : "Expires"} {new Date(exp).toLocaleString()}
            </p>
          )}
        </>
      )}
    </ToolCard>
  )
}
