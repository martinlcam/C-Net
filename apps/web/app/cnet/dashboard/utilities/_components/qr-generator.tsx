"use client"

import { Download, QrCode } from "lucide-react"
import QRCode from "qrcode"
import { useEffect, useState } from "react"
import { field, ToolCard } from "./tool-card"

export function QrGenerator() {
  const [text, setText] = useState("")
  // a data URL, or null when the text will not fit in one code
  const [code, setCode] = useState<string | null>(null)

  useEffect(() => {
    if (!text.trim()) return
    let stale = false
    QRCode.toDataURL(text.trim(), { width: 400, margin: 2 })
      .then((url) => !stale && setCode(url))
      .catch(() => !stale && setCode(null))
    return () => {
      stale = true
    }
  }, [text])

  const empty = text.trim() === ""

  return (
    <ToolCard
      icon={QrCode}
      tint="bg-gc-violet/25 text-gc-violet"
      title="QR Code Generator"
      blurb="Turn a link or some text into a QR code"
    >
      <input
        type="text"
        aria-label="Link or text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Link or text"
        className={field}
      />
      {!empty && !code && (
        <p role="alert" className="text-accent-red-80 text-sm">
          That is too much text for one QR code.
        </p>
      )}
      {!empty && code && (
        <div className="flex flex-col items-center gap-3">
          {/* biome-ignore lint/performance/noImgElement: a data URL made in the browser */}
          <img src={code} alt="QR code" className="size-48 rounded-lg" />
          <a
            href={code}
            download="qrcode.png"
            className="inline-flex items-center gap-1.5 text-gc-faint text-sm transition-colors duration-150 ease-snap hover:text-gc-ink"
          >
            <Download className="size-3.5" aria-hidden="true" />
            Download PNG
          </a>
        </div>
      )}
    </ToolCard>
  )
}
