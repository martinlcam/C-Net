"use client"

import { Download, ImageDown } from "lucide-react"
import { useEffect, useState } from "react"
import { Spinner } from "@/components/Spinner"
import { FileDrop, ToolCard } from "./tool-card"

type Result = { url: string; size: number; width: number; height: number }

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

async function shrink(file: File, quality: number, maxWidth: number) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, Math.max(1, maxWidth) / bitmap.width)
  const canvas = new OffscreenCanvas(
    Math.round(bitmap.width * scale),
    Math.round(bitmap.height * scale)
  )
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("No 2D canvas")
  // JPEG has no transparency; without this a see-through PNG comes out black
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: quality / 100 })
  return { blob, width: canvas.width, height: canvas.height }
}

export function ImageCompressor() {
  const [file, setFile] = useState<File | null>(null)
  const [quality, setQuality] = useState(80)
  const [maxWidth, setMaxWidth] = useState(1920)
  // null while working; "failed" when the browser cannot read the image
  const [result, setResult] = useState<Result | "failed" | null>(null)

  // re-runs when a setting changes, so the sliders act on the image already dropped
  useEffect(() => {
    if (!file) return
    let stale = false
    let url = ""
    setResult(null)
    shrink(file, quality, maxWidth)
      .then(({ blob, width, height }) => {
        if (stale) return
        url = URL.createObjectURL(blob)
        setResult({ url, size: blob.size, width, height })
      })
      .catch(() => !stale && setResult("failed"))
    return () => {
      stale = true
      URL.revokeObjectURL(url)
    }
  }, [file, quality, maxWidth])

  const saved = file && result && result !== "failed" ? 1 - result.size / file.size : 0

  return (
    <ToolCard
      icon={ImageDown}
      tint="bg-gc-blue/25 text-gc-blue"
      title="Image Compressor"
      blurb="Shrink an image to a JPEG without it leaving your browser"
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-gc-ink text-sm">
        <label className="flex items-center gap-2">
          <span>Quality</span>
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
        <label className="flex items-center gap-2">
          <span>Max width</span>
          <input
            type="number"
            min={100}
            max={8000}
            step={100}
            value={maxWidth}
            onChange={(e) => setMaxWidth(Number(e.target.value))}
            className="h-8 w-20 rounded-lg bg-gc-paper px-2 font-mono text-xs outline-none"
          />
          <span className="text-gc-faint text-xs">px</span>
        </label>
      </div>

      <FileDrop accept="image/*" onFile={setFile}>
        {file ? <span className="max-w-full truncate text-gc-ink">{file.name}</span> : null}
        {file && result === null ? (
          <Spinner name="compressing" size={24} label="Compressing" />
        ) : (
          "Drop an image or click to pick one"
        )}
      </FileDrop>

      {result === "failed" && (
        <p role="alert" className="text-accent-red-80 text-sm">
          This browser cannot read that image.
        </p>
      )}
      {file && result && result !== "failed" && (
        <div className="flex items-center justify-between gap-4 rounded-lg bg-gc-paper px-4 py-3 text-sm">
          <div>
            <p className="text-gc-ink">
              {formatSize(file.size)} → {formatSize(result.size)}
              {saved > 0 ? (
                <span className="ml-2 text-gc-green">{Math.round(saved * 100)}% smaller</span>
              ) : (
                <span className="ml-2 text-gc-faint">no smaller; keep the original</span>
              )}
            </p>
            <p className="text-gc-faint text-xs">
              {result.width} × {result.height}px · JPEG
            </p>
          </div>
          <a
            href={result.url}
            download={`${file.name.replace(/\.[^.]+$/, "")}-compressed.jpg`}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-gc-faint transition-colors duration-150 ease-snap hover:bg-gc-surface hover:text-gc-ink"
          >
            <Download className="size-3.5" aria-hidden="true" />
            Download
          </a>
        </div>
      )}
    </ToolCard>
  )
}
