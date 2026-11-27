"use client"

import { CheckCircle2, FileDigit, XCircle } from "lucide-react"
import { useRef, useState } from "react"
import { Spinner } from "@/components/Spinner"
import { FileDrop, ToolCard } from "./tool-card"

async function sha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

type SlotProps = {
  label: string
  /** The file's hash once known; null while a new file is being read or it failed. */
  onHash: (hash: string | null) => void
}

function Slot({ label, onHash }: Readonly<SlotProps>) {
  const [file, setFile] = useState<{ name: string; hash?: string; failed?: boolean } | null>(null)
  const latest = useRef(0)

  const take = async (picked: File) => {
    const { name } = picked
    // a second file dropped mid-read must win over the first one's late result
    latest.current += 1
    const turn = latest.current
    setFile({ name })
    onHash(null)
    const hash = await sha256(picked).catch(() => undefined)
    if (turn !== latest.current) return
    setFile({ name, hash, failed: !hash })
    onHash(hash ?? null)
  }

  return (
    <FileDrop onFile={take}>
      {file ? <span className="max-w-full truncate text-gc-ink">{file.name}</span> : label}
      {file && !file.hash && !file.failed && <Spinner name="scanning" size={24} label="Reading" />}
      {file?.failed && <span className="text-accent-red-80">Too large to read in the browser</span>}
      {file?.hash && <span className="break-all font-mono text-[11px]">{file.hash}</span>}
    </FileDrop>
  )
}

export function HashComparator() {
  const [a, setA] = useState<string | null>(null)
  const [b, setB] = useState<string | null>(null)
  const same = a === b

  return (
    <ToolCard
      icon={FileDigit}
      tint="bg-gc-blue/25 text-gc-blue"
      title="Checksum Comparator"
      blurb="Drop two files to see whether they are the same"
    >
      <div className="flex gap-3">
        <Slot label="Drop file A" onHash={setA} />
        <Slot label="Drop file B" onHash={setB} />
      </div>
      {a && b && (
        <output
          className={`flex items-center gap-2 rounded-lg px-4 py-3 text-sm ${
            same ? "bg-gc-green/10 text-gc-green" : "bg-accent-red-10 text-accent-red-80"
          }`}
        >
          {same ? (
            <CheckCircle2 className="size-4 flex-none" aria-hidden="true" />
          ) : (
            <XCircle className="size-4 flex-none" aria-hidden="true" />
          )}
          {same
            ? "Identical: the SHA-256 hashes match"
            : "Different: the SHA-256 hashes do not match"}
        </output>
      )}
    </ToolCard>
  )
}
