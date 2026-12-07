"use client"

import Script from "next/script"
import { useEffect, useRef, useState } from "react"

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string
      theme: "light" | "dark" | "auto"
      size: "normal" | "flexible" | "compact"
      callback: (token: string) => void
      "expired-callback": () => void
      "error-callback": () => void
    }
  ) => string
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

type Props = {
  siteKey: string
  /** Called with a fresh token once the visitor passes, and with null when it lapses. */
  onToken: (token: string | null) => void
  className?: string
}

/*
 * Cloudflare's "let us know you're human" box. It checks the browser on its own and ticks
 * itself; a token lasts five minutes and works once, and the widget fetches a new one when
 * the old one runs out.
 */
export function TurnstileBox({ siteKey, onToken, className }: Readonly<Props>) {
  const holder = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const report = useRef(onToken)
  report.current = onToken

  useEffect(() => {
    const api = window.turnstile
    if (!ready || !api || !holder.current) return

    const id = api.render(holder.current, {
      sitekey: siteKey,
      theme: "light",
      size: "flexible",
      callback: (token) => report.current(token),
      "expired-callback": () => report.current(null),
      "error-callback": () => report.current(null),
    })
    return () => api.remove(id)
  }, [ready, siteKey])

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)}
      />
      {/* the widget is 65px tall; holding the space keeps the button below from jumping */}
      <div ref={holder} className={`min-h-[65px] w-full ${className ?? ""}`} />
    </>
  )
}
