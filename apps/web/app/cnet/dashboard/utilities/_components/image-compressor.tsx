"use client"

import { Download, ImageDown } from "lucide-react"
import { useCallback, useRef, useState } from "react"
import { Spinner } from "@/components/Spinner"

type Result = {
  originalSize: number
  compressedSize: number
  dataUrl: string
  width: number
  height: number
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function ImageCompressor() {
  const [result, setResult] = useState<Result | null>(null)
  const [compressing, setCompressing] = useState(false)
  const [quality, setQuality] = useState(80)
  const [maxWidth, setMaxWidth] = useState(1920)
  const [over, setOver] = useState(false)
  const [fileName, setFileName] = useState("")

  const compress = useCallback(
    async (file: File) => {
      setCompressing(true)
      setFileName(file.name)
      try {
        const bitmap = await createImageBitmap(file)
        const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1
        const w = Math.round(bitmap.width * scale)
        const h = Math.round(bitmap.height * scale)

        const canvas = new OffscreenCanvas(w, h)
        const ctx = canvas.getContext("2d")!
        ctx.drawImage(bitmap, 0, 0, w, h)

        const blob = await canvas.convertToBlob({
          type: "image/jpeg",
          quality: quality / 100,
        })

        const reader = new FileReader()
        const dataUrl = await new Promise<string>((resolve) => {
          reader.onload = () => resolve(reader.result as string)
          reader.readAsDataURL(blob)
        })

        setResult({
          originalSize: file.size,
          compressedSize: blob.size,
          dataUrl,
          width: w,
          height: h,
        })
      } finally {
        setCompressing(false)
      }
    },
    [quality, maxWidth]
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setOver(false)
      const file = e.dataTransfer.files[0]
      if (file?.type.startsWith("image/")) compress(file)
    },
    [compress]
  )

  const handleClick = useCallback(() => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = "image/*"
    input.onchange = () => {
      const file = input.files?.[0]
      if (file) compress(file)
    }
    input.click()
  }, [compress])

  const reduction = result ? Math.round((1 - result.compressedSize / result.originalSize) * 100) : 0

  return (
    <div className="rounded-lg bg-gc-surface p-6">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gc-cyan/10">
          <ImageDown className="h-5 w-5 text-gc-cyan" />
        </div>
        <div>
          <h3 className="font-semibold text-gc-ink">Image Compressor</h3>
          <p className="text-gc-faint text-sm">Resize and compress images client-side</p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <label className="flex items-center gap-2 text-gc-ink text-sm">
            Quality
            <input
              type="range"
              min={10}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-24 accent-gc-ink"
            />
            <span className="w-8 font-mono text-gc-faint text-xs">{quality}%</span>
          </label>
          <label className="flex items-center gap-2 text-gc-ink text-sm">
            Max width
            <input
              type="number"
              min={100}
              max={8000}
              step={100}
              value={maxWidth}
              onChange={(e) => setMaxWidth(Number(e.target.value))}
              className="h-8 w-20 rounded-md bg-gc-paper px-2 font-mono text-gc-ink text-xs outline-none"
            />
            <span className="text-gc-faint text-xs">px</span>
          </label>
        </div>

        <button
          type="button"
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={handleDrop}
          onClick={handleClick}
          className={`flex min-h-28 w-full flex-col items-center justify-center rounded-lg border-2 border-dashed p-4 text-center transition-colors duration-150 ease-snap ${over ? "border-gc-cyan bg-gc-cyan/5" : "border-gc-surface-hover bg-gc-paper hover:border-gc-faint"}`}
        >
          {compressing ? (
            <Spinner size={24} />
          ) : (
            <p className="text-gc-faint text-sm">Drop an image or click to select</p>
          )}
        </button>

        {result ? (
          <div className="flex items-center justify-between gap-4 rounded-lg bg-gc-paper px-4 py-3">
            <div className="text-sm">
              <p className="text-gc-ink">
                {formatSize(result.originalSize)} → {formatSize(result.compressedSize)}
                <span className="ml-2 text-gc-green">-{reduction}%</span>
              </p>
              <p className="text-gc-faint text-xs">
                {result.width} × {result.height}px · JPEG
              </p>
            </div>
            <a
              href={result.dataUrl}
              download={fileName.replace(/\.[^.]+$/, "") + "-compressed.jpg"}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-gc-faint text-sm transition-colors duration-150 ease-snap hover:bg-gc-surface hover:text-gc-ink"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </a>
          </div>
        ) : null}
      </div>
    </div>
  )
}
