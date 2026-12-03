"use client"

import { AnimatePresence, motion } from "framer-motion"
import { CopyMinus, Download, ImagePlus, Save, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import type { Pet } from "@/lib/lowpoly/engine"
import { SNAP } from "../../../_components/dash-page"
import { Note, Section } from "./controls"
import { btn, btnOn } from "./styles"

export type VersionEntry = {
  key: string
  name: string
  created: number
  thumb?: string
  /** The vault file, for saved versions; samples have none until the first save. */
  fileId?: string
  sample?: boolean
}

const accept = "image/*,.heic,.heif"

export function AddPhotos({
  onFiles,
  dragging,
}: Readonly<{ onFiles: (files: File[]) => void; dragging: boolean }>) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed p-4 text-gc-faint text-sm transition-colors duration-150 ease-snap focus-within:border-gc-blue ${
        dragging ? "border-gc-blue bg-gc-blue/10" : "border-gc-surface-hover bg-gc-surface"
      }`}
    >
      <ImagePlus className="size-5 flex-none text-gc-ink" aria-hidden="true" />
      <span>
        <b className="font-semibold text-gc-ink">Add photos</b> or drop / paste
      </span>
      <input
        type="file"
        accept={accept}
        multiple
        className="sr-only"
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])])
          e.target.value = ""
        }}
      />
    </label>
  )
}

function Thumb({ pet, rev }: Readonly<{ pet: Pet; rev: number }>) {
  const ref = useRef<HTMLCanvasElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: rev means the pet was drawn again
  useEffect(() => {
    const c = ref.current?.getContext("2d")
    const src = pet.canvas
    if (!c || !pet.ready || !src.width) return
    c.clearRect(0, 0, 64, 64)
    const k = Math.min(64 / src.width, 64 / src.height)
    c.drawImage(
      src,
      (64 - src.width * k) / 2,
      (64 - src.height * k) / 2,
      src.width * k,
      src.height * k
    )
  }, [pet, rev])
  return (
    <canvas ref={ref} width={64} height={64} className="size-9 flex-none rounded-md bg-gc-paper" />
  )
}

export function PetList({
  pets,
  selected,
  rev,
  onSelect,
  onDedupe,
}: Readonly<{
  pets: Pet[]
  selected: string[]
  rev: number
  onSelect: (pet: Pet, add: boolean) => void
  onDedupe: () => void
}>) {
  return (
    <Section title="Pets">
      {pets.length > 0 ? (
        <ul className="-mx-1 max-h-72 space-y-0.5 overflow-y-auto">
          {pets.map((pet) => {
            const on = selected.includes(pet.id)
            return (
              <li key={pet.id}>
                <button
                  type="button"
                  disabled={!pet.ready}
                  onClick={(e) => onSelect(pet, e.shiftKey || e.metaKey)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-1 py-1 text-left text-sm transition-colors duration-150 ease-snap ${
                    on ? "bg-gc-paper text-gc-ink" : "text-gc-ink hover:bg-gc-surface-hover"
                  }`}
                >
                  <Thumb pet={pet} rev={rev} />
                  <span className="min-w-0 truncate">
                    {pet.ready
                      ? pet.name
                      : pet.error
                        ? `${pet.name} (couldn't cut out)`
                        : `${pet.name} (loading)`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <Note>No pets yet.</Note>
      )}
      <button type="button" onClick={onDedupe} className={btn}>
        <CopyMinus className="size-4" aria-hidden="true" />
        Remove duplicates
      </button>
    </Section>
  )
}

function when(ms: number): string {
  const d = new Date(ms)
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
}

export function VersionList({
  versions,
  canSave,
  onSave,
  onExport,
  onOpen,
  onDelete,
  saving,
}: Readonly<{
  versions: VersionEntry[]
  canSave: boolean
  onSave: () => void
  onExport: () => void
  onOpen: (v: VersionEntry) => void
  onDelete: (v: VersionEntry) => void
  saving: boolean
}>) {
  const [confirm, setConfirm] = useState<string | null>(null)
  return (
    <Section title="Versions">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onSave} disabled={!canSave || saving} className={btnOn}>
          <Save className="size-4" aria-hidden="true" />
          Save version
        </button>
        <button type="button" onClick={onExport} disabled={versions.length === 0} className={btn}>
          <Download className="size-4" aria-hidden="true" />
          Export versions
        </button>
      </div>
      <ul className="-mx-1 max-h-80 space-y-0.5 overflow-y-auto">
        <AnimatePresence initial={false}>
          {versions.map((v) => (
            <motion.li
              key={v.key}
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: SNAP }}
              className="group relative"
            >
              <button
                type="button"
                onClick={() => onOpen(v)}
                className="flex w-full items-center gap-2.5 rounded-lg px-1 py-1 pr-9 text-left text-sm transition-colors duration-150 ease-snap hover:bg-gc-surface-hover"
              >
                {v.thumb ? (
                  // biome-ignore lint/performance/noImgElement: a data URL thumbnail from the saved file
                  <img
                    src={v.thumb}
                    alt=""
                    className="size-9 flex-none rounded-md bg-gc-paper object-contain"
                  />
                ) : (
                  <span className="size-9 flex-none animate-pulse rounded-md bg-gc-paper" />
                )}
                <span className="min-w-0">
                  <b className="block truncate font-medium text-gc-ink">{v.name}</b>
                  <small className="text-gc-faint text-xs">
                    {v.sample ? "Sample" : when(v.created)}
                  </small>
                </span>
              </button>
              {confirm === v.key ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirm(null)
                    onDelete(v)
                  }}
                  onBlur={() => setConfirm(null)}
                  className="absolute top-1/2 right-1 -translate-y-1/2 rounded-lg bg-accent-red-10 px-2 py-1 text-accent-red-80 text-xs"
                >
                  Delete
                </button>
              ) : (
                <button
                  type="button"
                  title="Delete"
                  aria-label={`Delete ${v.name}`}
                  onClick={() => setConfirm(v.key)}
                  className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-full text-gc-faint opacity-0 transition-opacity duration-150 ease-snap hover:bg-gc-surface-hover hover:text-gc-ink focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <Note>
        Saved in your vault under Low Poly Pets › Versions. Deleted versions go to the vault&apos;s
        trash.
      </Note>
    </Section>
  )
}
