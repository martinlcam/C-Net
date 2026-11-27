"use client"

import { Download, QrCode } from "lucide-react"
import QRCode from "qrcode"
import { useCallback, useRef, useState } from "react"
import { Spinner } from "@/components/Spinner"
import { Button } from "@/stories/button/button"

export function QrGenerator() {
  const [text, setText] = useState("")
  const [dataUrl, setDataUrl] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const generate = useCallback(async () => {
    if (!text.trim()) return
    setGenerating(true)
    try {
      const url = await QRCode.toDataURL(text.trim(), {
        width: 400,
        margin: 2,
        color: { dark: "#000000", light: "#ffffff" },
      })
      setDataUrl(url)
    } finally {
      setGenerating(false)
    }
  }, [text])

  return (
    <div className="rounded-lg bg-gc-surface p-6">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gc-violet/10">
          <QrCode className="h-5 w-5 text-gc-violet" />
        </div>
        <div>
          <h3 className="font-semibold text-gc-ink">QR Code Generator</h3>
          <p className="text-gc-faint text-sm">Generate QR codes from text or URLs</p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex gap-3">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && generate()}
            placeholder="URL or text"
            className="h-11 min-w-0 flex-1 rounded-lg border border-transparent bg-gc-paper px-4 text-gc-ink text-sm outline-none transition-[border-color,box-shadow] duration-150 ease-snap placeholder:text-gc-faint focus:border-gc-surface-hover focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"
          />
          <Button onClick={generate} disabled={!text.trim() || generating}>
            {generating ? <Spinner size={16} /> : "Generate"}
          </Button>
        </div>

        {dataUrl ? (
          <div className="flex flex-col items-center gap-3">
            <div className="rounded-lg bg-white p-4">
              <img src={dataUrl} alt="QR Code" className="h-48 w-48" />
            </div>
            <a
              href={dataUrl}
              download="qrcode.png"
              className="inline-flex items-center gap-1.5 text-gc-faint text-sm transition-colors duration-150 ease-snap hover:text-gc-ink"
            >
              <Download className="h-3.5 w-3.5" />
              Download PNG
            </a>
          </div>
        ) : null}
      </div>
    </div>
  )
}
