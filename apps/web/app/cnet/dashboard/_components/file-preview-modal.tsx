"use client"

import * as DialogPrimitive from "@radix-ui/react-dialog"
import { ChevronLeft, ChevronRight, CloudAlert, Download, X } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { reprocessFile, type VaultFile, vaultUrl } from "@/lib/vault-api"
import { Button } from "@/stories/button/button"
import { previewKind } from "./file-preview"
import { formatBytes } from "./format"
import { MediaPlayer, type SubtitleSource } from "./media-player"
import { PanoramaPhoto } from "./PanoramaPhoto"
import { insvProxyName, panoramaLayout } from "./panorama"
import { findSubtitleSiblings, subtitleLabel } from "./subtitles"
import { SyntaxCodePreview } from "./syntax-code-preview"
import { useInstaCalibration } from "./use-insta-calibration"

/** Fetches a text/code file's contents for inline display. */
function TextPreview({ url }: Readonly<{ url: string }>) {
  const [content, setContent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setContent(null)
    setError(null)
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load file (${res.status})`)
        return res.text()
      })
      .then((text) => {
        if (!cancelled) setContent(text)
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [url])

  if (error) return <PreviewMessage>{error}</PreviewMessage>
  if (content === null) return <PreviewMessage>Loading preview…</PreviewMessage>

  return (
    <pre className="h-full w-full overflow-auto whitespace-pre-wrap break-words bg-white p-4 font-mono text-gc-ink text-xs">
      {content}
    </pre>
  )
}

function HtmlPreview({ url, filename }: Readonly<{ url: string; filename: string }>) {
  const [content, setContent] = useState<string | null>(null)
  const [mode, setMode] = useState<"preview" | "source">("preview")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load file (${res.status})`)
        return res.text()
      })
      .then((text) => {
        if (!cancelled) setContent(text)
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [url])

  if (error) return <PreviewMessage>{error}</PreviewMessage>
  if (content === null) return <PreviewMessage>Loading preview…</PreviewMessage>

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-1 border-gc-surface-hover border-b px-2 py-1.5">
        {(["preview", "source"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`rounded px-3 py-1 font-medium text-xs transition-colors duration-150 ease-snap ${
              mode === m ? "bg-gc-surface text-gc-ink" : "text-gc-faint hover:text-gc-ink"
            }`}
          >
            {m === "preview" ? "Preview" : "Source"}
          </button>
        ))}
      </div>
      <div className="relative flex-1 overflow-hidden">
        {mode === "preview" ? (
          <iframe
            srcDoc={content}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            className="h-full w-full border-0 bg-white"
            title={`Preview of ${filename}`}
          />
        ) : (
          <pre className="h-full w-full overflow-auto whitespace-pre-wrap break-words bg-white p-4 font-mono text-gc-ink text-xs">
            {content}
          </pre>
        )}
      </div>
    </div>
  )
}

function PreviewMessage({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-gc-faint">
      <CloudAlert className="h-8 w-8" />
      <p className="text-sm">{children}</p>
    </div>
  )
}

/** HEIC/HEIF — convert client-side since most browsers cannot render them in <img>. */
function HeicPreview({ url, alt }: Readonly<{ url: string; alt: string }>) {
  const [src, setSrc] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let objectUrl: string | null = null
    let cancelled = false
    setSrc(null)
    setError(null)

    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load file (${res.status})`)
        return res.blob()
      })
      .then(async (blob) => {
        const { default: heic2any } = await import("heic2any")
        const converted = await heic2any({ blob, toType: "image/jpeg", quality: 0.92 })
        const out = Array.isArray(converted) ? converted[0] : converted
        if (cancelled) return
        objectUrl = URL.createObjectURL(out)
        setSrc(objectUrl)
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [url])

  if (error) return <PreviewMessage>{error}</PreviewMessage>
  if (!src) return <PreviewMessage>Converting HEIC preview…</PreviewMessage>

  return (
    <div className="flex h-full w-full items-center justify-center overflow-auto p-4">
      {/* biome-ignore lint/performance/noImgElement: converted blob URL from heic2any */}
      <img src={src} alt={alt} className="max-h-full max-w-full object-contain" />
    </div>
  )
}

function PdfObject({ url, filename }: Readonly<{ url: string; filename: string }>) {
  return (
    <object
      data={`${url}#navpanes=0&view=FitH`}
      type="application/pdf"
      className="h-full w-full"
      title={`Preview of ${filename}`}
    >
      <iframe src={url} className="h-full w-full border-0" title={`Preview of ${filename}`} />
    </object>
  )
}

/**
 * Office/ODF/RTF — the worker converts the document to a cached PDF server-side. Probe
 * with HEAD; if it isn't ready, ask the API to (re)generate it and poll until it lands.
 */
function OfficePreview({ file }: Readonly<{ file: VaultFile }>) {
  const pdfUrl = vaultUrl(file.renderedPdfUrl)
  const [state, setState] = useState<"checking" | "preparing" | "ready" | "error">("checking")

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    let triggered = false
    let attempts = 0

    const probe = async () => {
      try {
        const res = await fetch(pdfUrl, { method: "HEAD" })
        if (cancelled) return
        if (res.ok) {
          setState("ready")
          return
        }
        if (!triggered) {
          triggered = true
          await reprocessFile(file.id).catch(() => {})
          if (cancelled) return
        }
        setState("preparing")
        if (attempts++ < 40) timer = setTimeout(probe, 3000)
        else setState("error")
      } catch {
        if (!cancelled) setState("error")
      }
    }
    void probe()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [pdfUrl, file.id])

  if (state === "error") {
    return (
      <PreviewMessage>Couldn't prepare a preview. Download the file to open it.</PreviewMessage>
    )
  }
  if (state !== "ready") return <PreviewMessage>Preparing preview…</PreviewMessage>
  return <PdfObject url={pdfUrl} filename={file.filename} />
}

function CsvPreview({ url }: Readonly<{ url: string }>) {
  const [rows, setRows] = useState<string[][] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setRows(null)
    setError(null)
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load file (${res.status})`)
        return res.text()
      })
      .then(async (text) => {
        const { default: Papa } = await import("papaparse")
        const parsed = Papa.parse<string[]>(text.trim(), { skipEmptyLines: true })
        if (!cancelled) setRows((parsed.data as string[][]).slice(0, 1000))
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [url])

  if (error) return <PreviewMessage>{error}</PreviewMessage>
  if (rows === null) return <PreviewMessage>Loading preview…</PreviewMessage>
  if (rows.length === 0) return <PreviewMessage>Empty file.</PreviewMessage>

  const [header, ...body] = rows
  return (
    <div className="h-full w-full overflow-auto bg-white">
      <table className="w-full border-collapse text-left text-gc-ink text-xs">
        <thead className="sticky top-0 bg-gc-surface">
          <tr>
            {header.map((cell, i) => (
              <th
                // biome-ignore lint/suspicious/noArrayIndexKey: CSV columns are positional
                key={i}
                className="border border-gc-surface-hover px-2 py-1 font-semibold whitespace-nowrap"
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, r) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: CSV rows are positional
            <tr key={r} className="even:bg-gc-surface/40">
              {row.map((cell, c) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: CSV cells are positional
                <td key={c} className="border border-gc-surface-hover px-2 py-1 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

type EpubRendition = { prev: () => void; next: () => void; destroy: () => void }

function EpubPreview({ url, filename }: Readonly<{ url: string; filename: string }>) {
  const hostRef = useRef<HTMLDivElement>(null)
  const renditionRef = useRef<EpubRendition | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const host = hostRef.current
    if (!host) return
    setLoading(true)
    setError(null)
    host.innerHTML = ""

    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load file (${res.status})`)
        return res.arrayBuffer()
      })
      .then(async (buffer) => {
        if (cancelled || !hostRef.current) return
        const { default: ePub } = await import("epubjs")
        const book = ePub(buffer)
        const rendition = book.renderTo(hostRef.current, {
          width: "100%",
          height: "100%",
          spread: "auto",
        })
        renditionRef.current = rendition as unknown as EpubRendition
        await rendition.display()
        if (!cancelled) setLoading(false)
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setError(err.message)
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
      renditionRef.current?.destroy()
      renditionRef.current = null
    }
  }, [url])

  if (error) return <PreviewMessage>{error}</PreviewMessage>

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="relative min-h-0 flex-1">
        <div ref={hostRef} className="h-full w-full" title={`Preview of ${filename}`} />
        {loading ? (
          <div className="absolute inset-0 flex items-center justify-center text-gc-faint text-sm">
            Loading book…
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center justify-center gap-2 border-gc-surface-hover border-t p-2">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          title="Previous page"
          onClick={() => renditionRef.current?.prev()}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          title="Next page"
          onClick={() => renditionRef.current?.next()}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}

/** Same-folder .srt/.vtt files that share the media file's name, offered as caption tracks. */
function MediaPreview({
  file,
  kind,
  siblings,
}: Readonly<{
  file: VaultFile
  kind: "video" | "audio"
  siblings: VaultFile[]
}>) {
  const subtitles = useMemo<SubtitleSource[]>(
    () =>
      findSubtitleSiblings(file.filename, siblings).map((s) => ({
        id: s.id,
        label: subtitleLabel(file.filename, s.filename),
        url: vaultUrl(s.previewUrl),
      })),
    [file.filename, siblings]
  )
  const panorama = kind === "video" && panoramaLayout(file.filename) !== null
  const calibration = useInstaCalibration(panorama ? file : null)

  return (
    <MediaPlayer
      key={file.id}
      kind={kind}
      src={vaultUrl(file.previewUrl)}
      title={file.filename}
      subtitles={subtitles}
      panorama={panorama}
      calibration={calibration}
    />
  )
}

/** An Insta360 8K original can't be decoded by a browser; point at its proxy when it's here. */
function OriginalNotice({ file, siblings, onOpen }: Readonly<PreviewBodyProps>) {
  const proxyName = insvProxyName(file.filename)
  const proxy = proxyName
    ? siblings.find((s) => s.filename.toLowerCase() === proxyName.toLowerCase())
    : undefined
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-gc-faint">
      <CloudAlert className="h-8 w-8" />
      <p className="text-sm">This is the camera's 8K original, which browsers can't decode.</p>
      {proxy ? (
        <>
          <p className="text-xs">
            The same clip is here as a low-res proxy you can look around in.
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={() => onOpen(proxy)}>
            Open the proxy
          </Button>
        </>
      ) : (
        <p className="text-xs">Upload the matching .lrv file to look around in it here.</p>
      )}
    </div>
  )
}

type PreviewBodyProps = {
  file: VaultFile
  siblings: VaultFile[]
  /** Show a different file in this modal (used to jump from an original to its proxy). */
  onOpen: (file: VaultFile) => void
}

function PreviewBody({ file, siblings, onOpen }: Readonly<PreviewBodyProps>) {
  const url = vaultUrl(file.previewUrl)
  const kind = previewKind(file.contentType, file.filename)

  if (kind === "image" && panoramaLayout(file.filename)) return <PanoramaPhoto url={url} />
  if (kind === "none" && insvProxyName(file.filename)) {
    return <OriginalNotice file={file} siblings={siblings} onOpen={onOpen} />
  }

  switch (kind) {
    case "image":
      return (
        <div className="flex h-full w-full items-center justify-center overflow-auto p-4">
          {/* biome-ignore lint/performance/noImgElement: signed cross-origin URL, not a static asset */}
          <img src={url} alt={file.filename} className="max-h-full max-w-full object-contain" />
        </div>
      )
    case "heic":
      return <HeicPreview url={url} alt={file.filename} />
    case "pdf":
      return <PdfObject url={url} filename={file.filename} />
    case "office":
      return <OfficePreview file={file} />
    case "csv":
      return <CsvPreview url={url} />
    case "epub":
      return <EpubPreview url={url} filename={file.filename} />
    case "video":
    case "audio":
      return <MediaPreview file={file} kind={kind} siblings={siblings} />
    case "html":
      return <HtmlPreview url={url} filename={file.filename} />
    case "code":
      return <SyntaxCodePreview url={url} filename={file.filename} contentType={file.contentType} />
    case "text":
      return <TextPreview url={url} />
    default:
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-gc-faint">
          <CloudAlert className="h-8 w-8" />
          <p className="text-sm">No preview available for this file type.</p>
          <p className="text-xs">Download the file to open it in another app.</p>
        </div>
      )
  }
}

export function FilePreviewModal({
  file,
  siblings = [],
  onClose,
}: Readonly<{
  file: VaultFile | null
  /** Other files in the same listing — used to find sidecar subtitles for media. */
  siblings?: VaultFile[]
  onClose: () => void
}>) {
  // A preview can hand over to a sibling (an 8K original opening its proxy) without the
  // caller's selection changing; a new selection always wins.
  const [swap, setSwap] = useState<{ from: string; to: VaultFile } | null>(null)
  const shown = file && swap?.from === file.id ? swap.to : file

  return (
    <DialogPrimitive.Root open={file !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        {/* The whole screen on a phone; a centred window from the `sm` breakpoint up. */}
        <DialogPrimitive.Content
          className="fixed inset-0 z-50 flex h-[100dvh] w-full flex-col overflow-hidden bg-white outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-[90vh] sm:w-[94vw] sm:max-w-[1800px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-lg sm:border sm:border-gc-surface-hover sm:shadow-2xl"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          {shown ? (
            <>
              <div className="flex shrink-0 items-center justify-between gap-3 border-gc-surface-hover border-b px-3 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:px-4 sm:py-3 sm:pt-3">
                <div className="min-w-0">
                  <DialogPrimitive.Title className="truncate font-semibold text-gc-ink text-sm">
                    {shown.filename}
                  </DialogPrimitive.Title>
                  <p className="text-gc-faint text-xs">{formatBytes(shown.size)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <a href={vaultUrl(shown.downloadUrl)} download={shown.filename}>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 sm:h-8 sm:w-8"
                      title="Download"
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                  </a>
                  <DialogPrimitive.Close asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 sm:h-8 sm:w-8"
                      title="Close"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </DialogPrimitive.Close>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-hidden bg-gc-surface">
                <PreviewBody
                  file={shown}
                  siblings={siblings}
                  onOpen={(to) => setSwap({ from: shown.id, to })}
                />
              </div>
            </>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
