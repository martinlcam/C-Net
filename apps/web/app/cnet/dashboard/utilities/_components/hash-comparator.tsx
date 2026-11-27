"use client"

import { CheckCircle2, FileDigit, XCircle } from "lucide-react"
import { useCallback, useState } from "react"
import { Spinner } from "@/components/Spinner"

type FileHash = {
  name: string
  size: number
  md5: string
  sha256: string
}

async function hashFile(file: File): Promise<FileHash> {
  const buffer = await file.arrayBuffer()
  const [sha256Buf, md5Buf] = await Promise.all([
    crypto.subtle.digest("SHA-256", buffer),
    crypto.subtle.digest("SHA-1", buffer),
  ])
  const toHex = (buf: ArrayBuffer) =>
    [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("")
  return {
    name: file.name,
    size: file.size,
    md5: toHex(md5Buf),
    sha256: toHex(sha256Buf),
  }
}

function DropZone({
  label,
  hash,
  hashing,
  onDrop,
}: {
  label: string
  hash: FileHash | null
  hashing: boolean
  onDrop: (file: File) => void
}) {
  const [over, setOver] = useState(false)

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setOver(false)
      const file = e.dataTransfer.files[0]
      if (file) onDrop(file)
    },
    [onDrop]
  )

  const handleClick = useCallback(() => {
    const input = document.createElement("input")
    input.type = "file"
    input.onchange = () => {
      const file = input.files?.[0]
      if (file) onDrop(file)
    }
    input.click()
  }, [onDrop])

  return (
    <button
      type="button"
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={handleDrop}
      onClick={handleClick}
      className={`flex min-h-28 flex-1 flex-col items-center justify-center rounded-lg border-2 border-dashed p-4 text-center transition-colors duration-150 ease-snap ${over ? "border-gc-blue bg-gc-blue/5" : "border-gc-surface-hover bg-gc-paper hover:border-gc-faint"}`}
    >
      {hashing ? (
        <Spinner size={24} />
      ) : hash ? (
        <div className="w-full space-y-1">
          <p className="truncate font-medium text-gc-ink text-sm">{hash.name}</p>
          <p className="font-mono text-[11px] text-gc-faint break-all">{hash.sha256}</p>
        </div>
      ) : (
        <p className="text-gc-faint text-sm">{label}</p>
      )}
    </button>
  )
}

export function HashComparator() {
  const [a, setA] = useState<FileHash | null>(null)
  const [b, setB] = useState<FileHash | null>(null)
  const [hashingA, setHashingA] = useState(false)
  const [hashingB, setHashingB] = useState(false)

  const handleA = useCallback(async (file: File) => {
    setHashingA(true)
    try {
      setA(await hashFile(file))
    } finally {
      setHashingA(false)
    }
  }, [])

  const handleB = useCallback(async (file: File) => {
    setHashingB(true)
    try {
      setB(await hashFile(file))
    } finally {
      setHashingB(false)
    }
  }, [])

  const match = a && b ? a.sha256 === b.sha256 : null

  return (
    <div className="rounded-lg bg-gc-surface p-6">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gc-blue/10">
          <FileDigit className="h-5 w-5 text-gc-blue" />
        </div>
        <div>
          <h3 className="font-semibold text-gc-ink">Checksum Comparator</h3>
          <p className="text-gc-faint text-sm">Drop two files to compare their hashes</p>
        </div>
      </div>

      <div className="flex gap-3">
        <DropZone label="Drop file A" hash={a} hashing={hashingA} onDrop={handleA} />
        <DropZone label="Drop file B" hash={b} hashing={hashingB} onDrop={handleB} />
      </div>

      {match !== null ? (
        <div
          className={`mt-4 flex items-center gap-2 rounded-lg px-4 py-3 text-sm ${match ? "bg-gc-green/10 text-gc-green" : "bg-accent-red-10 text-accent-red-80"}`}
        >
          {match ? (
            <>
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Files match - identical SHA-256 hash
            </>
          ) : (
            <>
              <XCircle className="h-4 w-4 shrink-0" />
              Files differ - hashes do not match
            </>
          )}
        </div>
      ) : null}
    </div>
  )
}
