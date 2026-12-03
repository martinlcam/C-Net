"use client"

import * as Tooltip from "@radix-ui/react-tooltip"
import {
  Brush,
  Download,
  Eraser,
  Eye,
  LayoutGrid,
  Pipette,
  Sticker,
  Trash2,
  Undo2,
} from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { cutOut, isImageFile } from "@/lib/lowpoly/cutout"
import {
  CARD_SIZE,
  cropToWork,
  downloadPng,
  fromSaved,
  outlined,
  type Pet,
  pendingPet,
  petKey,
  rebuildMask,
  render,
  restoreInto,
  sheet,
  thumb,
  toSaved,
  trimmed,
  withBackground,
} from "@/lib/lowpoly/engine"
import { darkFurHighlights, type FaceStyle, placeKit, withFace } from "@/lib/lowpoly/face"
import { FACE_KITS } from "@/lib/lowpoly/face-kit"
import { findFace } from "@/lib/lowpoly/find-face"
import {
  APP,
  type BoardSpot,
  DEFAULTS,
  newId,
  nextVersionName,
  type Params,
  parsePresets,
  petFileName,
  type SavedPet,
  type Stroke,
  versionFileName,
} from "@/lib/lowpoly/saved"
import { PetStore, readBoard, readPet, type SaveState } from "@/lib/lowpoly/vault-store"
import type { VaultFile } from "@/lib/vault-api"
import { ErrorNote } from "../../../_components/dash-page"
import { Board, freeSpot } from "./board"
import { IconButton, Note, Section, SliderRow, type Swatch, Swatches, ToolButton } from "./controls"
import { FaceRow } from "./face-row"
import { AddPhotos, PetList, type VersionEntry, VersionList } from "./lists"
import { type Mode, Stage, type Tool } from "./stage"
import { btn, btnSoft } from "./styles"

const PRESETS = "/tools/lowpoly-pets/presets.json"
const LOCK = "cnet-lowpoly-pets"

const PAINT: Swatch[] = [
  { value: "#2a1a14", title: "Eyes" },
  { value: "#000000", title: "Black" },
  { value: "#f4a7b9", title: "Blush" },
  { value: "#ffffff", title: "White" },
  { value: "#f2c94c", title: "Gold eyes" },
  {
    value: "rgba(70,45,30,0.28)",
    title: "Shadow (see-through)",
    style: "linear-gradient(135deg,#bfb3aa,#8d7d72)",
  },
  {
    value: "rgba(255,255,255,0.4)",
    title: "Highlight (see-through)",
    style: "linear-gradient(135deg,#fff,#e9e4df)",
  },
]

const BACKGROUNDS: Swatch[] = [
  { value: "#e9ebed", title: "Grey" },
  { value: "#ffffff", title: "White" },
  { value: "#f6e7d8", title: "Cream" },
  { value: "#ffd6e3", title: "Pink" },
  { value: "#cfe3ff", title: "Blue" },
  { value: "#1d1d1f", title: "Black" },
]

type SliderSpec = {
  key: keyof Params
  label: string
  min: number
  max: number
  step: number
  format: (v: number) => string
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const SHAPE: SliderSpec[] = [
  {
    key: "eps",
    label: "Silhouette corners",
    min: 0.3,
    max: 5,
    step: 0.05,
    format: (v) => `${v.toFixed(2)}%`,
  },
  { key: "pts", label: "Inner polygons", min: 0, max: 5, step: 1, format: String },
]
const COLOUR: SliderSpec[] = [
  {
    key: "soft",
    label: "Softness",
    min: 0.3,
    max: 8,
    step: 0.1,
    format: (v) => `${v.toFixed(1)}%`,
  },
  { key: "sat", label: "Saturation", min: 0.5, max: 1.8, step: 0.01, format: (v) => v.toFixed(2) },
  { key: "con", label: "Contrast", min: 0.6, max: 1.6, step: 0.01, format: (v) => v.toFixed(2) },
  {
    key: "lift",
    label: "Brightness",
    min: -40,
    max: 40,
    step: 1,
    format: (v) => (v > 0 ? `+${v}` : String(v)),
  },
]
const FINISH: SliderSpec[] = [
  { key: "grain", label: "Fine grain", min: 0, max: 1, step: 0.01, format: pct },
  {
    key: "border",
    label: "Sticker border",
    min: 0,
    max: 30,
    step: 1,
    format: (v) => (v ? `${v} px` : "off"),
  },
]

type Lock = "mine" | "elsewhere" | "lost" | "none"

const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? "")
const errText = (err: unknown) => (err instanceof Error ? err.message : String(err))

function spotOf(pet: Pet): BoardSpot {
  return { petId: pet.id, pos: pet.pos, size: pet.size, z: pet.z }
}

function applySpot(pet: Pet, spot: BoardSpot | undefined) {
  if (!spot) return
  if (spot.pos) pet.pos = spot.pos
  if ((spot.size ?? 0) > 0) pet.size = spot.size as number
  if (spot.z) pet.z = spot.z
}

/** Run `fn` over `items`, a few at a time. */
async function eachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item)
    })
  )
}

export function Studio() {
  const pets = useRef<Pet[]>([])
  const [rev, setRev] = useState(0)
  const bump = useCallback(() => setRev((r) => r + 1), [])
  const [primary, setPrimary] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const lastParams = useRef<Params>({ ...DEFAULTS })
  const zTop = useRef(1)

  const [mode, setMode] = useState<Mode>("edit")
  const [tool, setTool] = useState<Tool>(null)
  const [colour, setColour] = useState("#2a1a14")
  const [brushSize, setBrushSize] = useState(14)
  const [brushSoft, setBrushSoft] = useState(3)
  const [background, setBackground] = useState("#e9ebed")
  const [bgExport, setBgExport] = useState(false)
  const [stageHidden, setStageHidden] = useState(false)
  const [status, setStatus] = useState("")
  const [findingFace, setFindingFace] = useState(false)
  const [dragging, setDragging] = useState(false)

  const [loading, setLoading] = useState(true)
  const [vaultError, setVaultError] = useState<string | null>(null)
  const [save, setSave] = useState<SaveState | null>(null)
  const [lock, setLock] = useState<Lock>("none")
  const lockRef = useRef<Lock>("none")
  const releaseLock = useRef<() => void>(() => undefined)

  const [versions, setVersions] = useState<VersionEntry[]>([])
  const versionData = useRef(new Map<string, SavedPet | Promise<SavedPet | null>>())
  const versionFiles = useRef(new Map<string, VaultFile>())
  const [savingVersion, setSavingVersion] = useState(false)

  const store = useRef<PetStore | null>(null)
  const dirty = useRef(new Set<string>())
  const boardDirty = useRef(false)
  const samplesUnsaved = useRef(false)
  const flushTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const stageHiddenRef = useRef(false)
  stageHiddenRef.current = stageHidden

  const find = useCallback((id: string | null) => pets.current.find((p) => p.id === id) ?? null, [])
  const sel = find(primary)
  const shown = sel?.ready ? sel.params : lastParams.current

  // ---------- saving ----------

  const flush = useCallback(async () => {
    const s = store.current
    if (!s || lockRef.current !== "mine") return
    if (samplesUnsaved.current) {
      // the samples become the user's own with the first change, as the original seeded them
      samplesUnsaved.current = false
      for (const p of pets.current) if (p.sample) dirty.current.add(p.id)
      boardDirty.current = true
      const samples = versions.filter((v) => v.sample)
      for (const v of samples) {
        const data = await versionData.current.get(v.key)
        if (!data) continue
        try {
          const file = await s.saveVersion(data, versionFileName(data.name))
          setVersions((vs) =>
            vs.map((o) => (o.key === v.key ? { ...o, sample: false, fileId: file.id } : o))
          )
        } catch (err) {
          setSave({ kind: "failed", error: errText(err) })
        }
      }
    }
    for (const id of dirty.current) {
      const pet = find(id)
      if (!pet?.ready) continue
      pet.sample = false
      s.savePet(toSaved(pet, { thumb: thumb(pet) }), petFileName(pet.name, pet.id))
    }
    dirty.current.clear()
    if (boardDirty.current) {
      boardDirty.current = false
      s.saveBoard({
        board: pets.current.filter((p) => p.ready).map(spotOf),
        hideStage: stageHiddenRef.current,
      })
    }
  }, [versions, find])
  const flushRef = useRef(flush)
  flushRef.current = flush

  const schedule = useCallback(() => {
    clearTimeout(flushTimer.current)
    flushTimer.current = setTimeout(() => void flushRef.current(), 1500)
  }, [])

  const markDirty = useCallback(
    (pet: Pet) => {
      dirty.current.add(pet.id)
      if (pet.sample) samplesUnsaved.current = true
      schedule()
    },
    [schedule]
  )
  const markBoard = useCallback(() => {
    boardDirty.current = true
    if (pets.current.some((p) => p.sample)) samplesUnsaved.current = true
    schedule()
  }, [schedule])

  // warn before leaving while a save is still on its way
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (dirty.current.size > 0 || boardDirty.current || store.current?.busy) e.preventDefault()
    }
    addEventListener("beforeunload", onLeave)
    return () => removeEventListener("beforeunload", onLeave)
  }, [])

  // ---------- one tab at a time ----------

  // Only one tab saves. A second tab waits in line and takes over by itself when the first
  // closes, or straight away when asked to; the first then stops writing.
  const waitingForLock = useRef<AbortController | null>(null)
  const takeLock = useCallback(
    (steal: boolean): (() => void) => {
      const becomeOwner = () => {
        lockRef.current = "mine"
        setLock("mine")
        if (dirty.current.size > 0 || boardDirty.current) schedule()
      }
      if (!("locks" in navigator)) {
        becomeOwner()
        return () => undefined
      }
      let cancelled = false
      let granted = false
      waitingForLock.current?.abort()
      const waiting = steal ? null : new AbortController()
      waitingForLock.current = waiting
      const slow = setTimeout(() => {
        if (!granted && !cancelled) {
          lockRef.current = "elsewhere"
          setLock("elsewhere")
        }
      }, 400)
      navigator.locks
        .request(LOCK, steal ? { steal: true } : { signal: waiting?.signal }, () => {
          granted = true
          clearTimeout(slow)
          if (cancelled) return
          becomeOwner()
          return new Promise<void>((resolve) => {
            releaseLock.current = resolve
          })
        })
        .catch(() => {
          // a wait we called off ourselves is not a takeover
          if (!granted || cancelled) return
          lockRef.current = "lost"
          setLock("lost")
        })
      return () => {
        cancelled = true
        clearTimeout(slow)
        waiting?.abort()
        releaseLock.current()
      }
    },
    [schedule]
  )

  useEffect(() => takeLock(false), [takeLock])

  // ---------- loading ----------

  const addLoaded = useCallback(
    (pet: Pet) => {
      zTop.current = Math.max(zTop.current, pet.z)
      pets.current.push(pet)
      bump()
    },
    [bump]
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on open
  useEffect(() => {
    let gone = false
    const s = new PetStore((state) => !gone && setSave(state))
    const loadSamples = async () => {
      const res = await fetch(PRESETS)
      if (!res.ok) throw new Error(`The samples could not be loaded (${res.status})`)
      const { versions: vs, board } = parsePresets(await res.json())
      for (const v of vs) versionData.current.set(v.id, v)
      setVersions(
        vs.map((v) => ({
          key: v.id,
          name: v.name,
          created: v.created,
          thumb: v.thumb,
          sample: true,
        }))
      )
      // open them in their board order, each pet where it was laid out
      const order =
        board.length > 0
          ? board.flatMap((b) => vs.filter((v) => v.petId === b.petId))
          : [...vs].sort((a, b) => a.created - b.created)
      for (const v of vs) if (!order.includes(v)) order.push(v)
      for (const v of order) {
        const pet = await fromSaved(v)
        if (gone) return
        pet.sample = true
        pet.pos = freeSpot(pets.current, 900)
        applySpot(
          pet,
          board.find((b) => b.petId === pet.id)
        )
        pet.z = pet.z || ++zTop.current
        addLoaded(pet)
      }
      // the original opened each sample in turn, so the last one ended up selected
      const last = pets.current.at(-1)
      if (last) select(last)
      if (vs.length > 0)
        setStatus(`Loaded ${vs.length} sample sticker${vs.length === 1 ? "" : "s"}`)
    }
    ;(async () => {
      let listing: Awaited<ReturnType<PetStore["list"]>>
      try {
        listing = await s.list()
        store.current = s
      } catch (err) {
        setVaultError(errText(err))
        await loadSamples().catch((e) => setStatus(errText(e)))
        setLoading(false)
        return
      }
      if (!listing.exists) {
        await loadSamples().catch((e) => setStatus(errText(e)))
        setLoading(false)
        return
      }
      for (const f of listing.versions) versionFiles.current.set(f.id, f)
      const board = listing.board ? await readBoard(listing.board).catch(() => null) : null
      if (board?.hideStage) setStageHidden(true)
      setVersions(
        listing.versions
          .map((f) => ({
            key: f.id,
            fileId: f.id,
            name: f.filename.replace(/\.json$/, ""),
            created: f.sourceModifiedAt ? Date.parse(f.sourceModifiedAt) : 0,
          }))
          .sort((a, b) => b.created - a.created)
      )
      const failed: string[] = []
      await eachLimited(listing.pets, 3, async (file) => {
        try {
          const saved = await readPet(file)
          if (!saved || gone) return
          const pet = await fromSaved(saved, saved.id)
          applySpot(
            pet,
            board?.board.find((b) => b.petId === pet.id)
          )
          s.track(pet.id, file.id)
          addLoaded(pet)
        } catch {
          failed.push(file.filename)
        }
      })
      if (gone) return
      pets.current.sort((a, b) => a.z - b.z)
      const first = pets.current.find((p) => p.ready)
      if (first) select(first)
      setLoading(false)
      if (failed.length > 0) setStatus(`Could not open ${failed.join(", ")}`)
      // version thumbnails and names come from the files themselves
      await eachLimited(listing.versions, 3, async (file) => {
        const v = await loadVersion({ key: file.id, name: file.filename, created: 0 })
        if (!v || gone) return
        versionData.current.set(file.id, v)
        setVersions((vs) =>
          vs.map((o) => (o.key === file.id ? { ...o, name: v.name, thumb: v.thumb } : o))
        )
      })
    })()
    return () => {
      gone = true
    }
  }, [])

  // ---------- selecting ----------

  const select = useCallback((pet: Pet | null, add = false) => {
    if (!pet) {
      setPrimary(null)
      setSelected([])
      return
    }
    setSelected((cur) => {
      if (!add) return [pet.id]
      if (cur.includes(pet.id) && cur.length > 1) return cur.filter((id) => id !== pet.id)
      return [...new Set([...cur, pet.id])]
    })
    setPrimary((cur) => {
      if (add && selectedRef.current.includes(pet.id) && selectedRef.current.length > 1) {
        const rest = selectedRef.current.filter((id) => id !== pet.id)
        return rest[rest.length - 1] ?? cur
      }
      return pet.id
    })
    if (pet.ready) lastParams.current = { ...pet.params }
  }, [])
  const selectedRef = useRef<string[]>([])
  selectedRef.current = selected

  useEffect(() => {
    if (selected.length > 1)
      setStatus(`${selected.length} stickers selected. Slider changes apply to all of them.`)
  }, [selected])

  const targets = useCallback((): Pet[] => {
    const many = selectedRef.current.map(find).filter((p): p is Pet => !!p?.ready)
    if (many.length > 0) return many
    const one = find(primary)
    return one?.ready ? [one] : []
  }, [primary, find])

  // ---------- adding photos ----------

  /**
   * Paint one of her face styles on a pet (finding its face first if that hasn't been done), or
   * take the face off with null. Only face strokes change; one undo takes the change back.
   */
  const paintFace = useCallback(
    async (pet: Pet, style: FaceStyle | null) => {
      if (!pet.ready) return
      setFindingFace(true)
      try {
        let face: Stroke[] = []
        if (style) {
          if (pet.face === undefined) pet.face = await findFace(pet, setStatus)
          if (!pet.face) {
            markDirty(pet)
            setStatus("Couldn't find a face. Paint one in the Paint section.")
            return
          }
          const kit = FACE_KITS.find((k) => k.style === style) ?? FACE_KITS[0]
          face = [
            ...placeKit(kit, pet.face),
            ...darkFurHighlights(pet.photo, pet.w, pet.h, pet.face, style),
          ]
        }
        const before = pet.strokes
        pet.strokes = withFace(before, face)
        pet.paintUndo.push({ before, after: pet.strokes.length })
        render(pet)
        markDirty(pet)
        setStatus(style ? "Painted a face" : "Took the face off")
      } catch (err) {
        setStatus(`Couldn't find a face: ${errText(err)}`)
      } finally {
        setFindingFace(false)
        bump()
      }
    },
    [bump, markDirty]
  )

  const work = useRef(Promise.resolve())
  const boardWidth = useRef(900)

  const addFiles = useCallback(
    (list: File[]) => {
      const files = list.filter(isImageFile)
      for (const file of files) {
        const pet = pendingPet(file.name.replace(/\.[^.]+$/, "") || "pet", lastParams.current)
        pet.pos = freeSpot(pets.current, boardWidth.current)
        pet.z = ++zTop.current
        pets.current.push(pet)
        bump()
        work.current = work.current.then(async () => {
          try {
            setStatus(`Removing background: ${pet.name}`)
            const { original, cutout } = await cutOut(file, setStatus)
            Object.assign(pet, cropToWork(original, cutout), { cutUndo: [], ready: true })
            rebuildMask(pet)
            render(pet)
            if (!find(primaryRef.current)?.ready) select(pet)
            markDirty(pet)
            markBoard()
            setStatus("")
            // a new pet gets her Fluffy face; finding it never fails the pet itself
            if (pet.strokes.length === 0) await paintFace(pet, "fluffy")
          } catch (err) {
            pet.error = errText(err)
            setStatus(`Couldn't cut out ${pet.name}: ${pet.error}`)
          }
          bump()
        })
      }
    },
    [bump, markBoard, markDirty, select, find, paintFace]
  )
  const primaryRef = useRef(primary)
  primaryRef.current = primary

  // drop or paste photos anywhere on the page
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return
      e.preventDefault()
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false)
    }
    const drop = (e: DragEvent) => {
      setDragging(false)
      if (!e.dataTransfer || e.dataTransfer.files.length === 0) return
      e.preventDefault()
      addFiles([...e.dataTransfer.files])
    }
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.items ?? [])]
        .filter((i) => i.type.startsWith("image/"))
        .map((i) => i.getAsFile())
        .filter((f): f is File => !!f)
      if (files.length > 0) addFiles(files)
    }
    document.addEventListener("dragover", over)
    document.addEventListener("dragleave", leave)
    document.addEventListener("drop", drop)
    document.addEventListener("paste", paste)
    return () => {
      document.removeEventListener("dragover", over)
      document.removeEventListener("dragleave", leave)
      document.removeEventListener("drop", drop)
      document.removeEventListener("paste", paste)
    }
  }, [addFiles])

  // ---------- editing ----------

  const pending = useRef(new Set<Pet>())
  const frame = useRef(0)
  const rerender = useCallback(
    (list: Pet[]) => {
      for (const p of list) pending.current.add(p)
      if (frame.current) return
      frame.current = requestAnimationFrame(() => {
        frame.current = 0
        for (const p of pending.current) {
          render(p)
          markDirty(p)
        }
        pending.current.clear()
        bump()
      })
    },
    [bump, markDirty]
  )

  const setParam = (key: keyof Params, v: number) => {
    lastParams.current = { ...lastParams.current, [key]: v }
    const list = targets()
    for (const p of list) p.params = { ...p.params, [key]: v }
    if (list.length > 0) rerender(list)
    else bump()
  }

  const edited = useCallback(
    (pet: Pet) => {
      if (mode === "cut") {
        rebuildMask(pet)
        render(pet)
      }
      markDirty(pet)
      bump()
    },
    [mode, markDirty, bump]
  )

  const undoCut = () => {
    const pet = find(primary)
    const last = pet?.cutUndo.pop()
    if (!pet || !last) return
    pet.alphaEdit = last
    rebuildMask(pet)
    render(pet)
    markDirty(pet)
    bump()
  }
  const undoPaint = () => {
    const pet = find(primary)
    if (!pet) return
    // a face change comes back as one step, once the strokes painted after it are undone
    const face = pet.paintUndo.at(-1)
    if (face && face.after === pet.strokes.length) {
      pet.strokes = face.before
      pet.paintUndo.pop()
    } else if (pet.strokes.length > 0) pet.strokes.pop()
    else return
    render(pet)
    markDirty(pet)
    bump()
  }
  const clearPaint = () => {
    const pet = find(primary)
    if (!pet?.ready) return
    pet.strokes = []
    render(pet)
    markDirty(pet)
    bump()
  }

  const toggleTool = (t: Exclude<Tool, null>) => setTool((cur) => (cur === t ? null : t))
  const pickColour = (c: string) => {
    setColour(c)
    if (tool !== "paint") setTool("paint")
  }
  const changeMode = (m: Mode) => {
    setMode(m)
    if (m !== "edit") setTool(null)
  }

  const removePets = useCallback(
    (list: Pet[]) => {
      if (list.length === 0) return
      const ids = new Set(list.map((p) => p.id))
      pets.current = pets.current.filter((p) => !ids.has(p.id))
      for (const p of list) {
        dirty.current.delete(p.id)
        if (!p.sample && lockRef.current === "mine")
          store.current
            ?.removePet(p.id)
            .catch((err) => setSave({ kind: "failed", error: errText(err) }))
      }
      setSelected((cur) => cur.filter((id) => !ids.has(id)))
      if (primaryRef.current && ids.has(primaryRef.current))
        select(pets.current.find((p) => p.ready) ?? null)
      markBoard()
      bump()
      return list.length
    },
    [bump, markBoard, select]
  )

  const dedupe = () => {
    const keep = new Map<string, Pet>()
    const gone: Pet[] = []
    for (const p of pets.current.filter((p) => p.ready).sort((a, b) => b.z - a.z)) {
      const k = petKey(p)
      if (keep.has(k)) gone.push(p)
      else keep.set(k, p)
    }
    removePets(gone)
    setStatus(
      gone.length > 0
        ? `Removed ${gone.length} duplicate${gone.length === 1 ? "" : "s"}`
        : "No duplicates found"
    )
  }

  // shortcuts: B brush, E eraser, I eyedropper, [ ] brush size, Esc drops the tool,
  // Ctrl+Z undoes, Delete removes the selected stickers
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing()) return
      if ((e.key === "Delete" || e.key === "Backspace") && !e.metaKey && !e.ctrlKey) {
        const gone = targets()
        if (gone.length === 0) return
        e.preventDefault()
        removePets(gone)
        setStatus(`Removed ${gone.length} sticker${gone.length === 1 ? "" : "s"}`)
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault()
        if (mode === "cut") undoCut()
        else undoPaint()
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      const use = (t: Exclude<Tool, null>) => {
        if (mode !== "edit") setMode("edit")
        setTool(t)
      }
      if (k === "b") use("paint")
      else if (k === "e") use("erase")
      else if (k === "i") use("pick")
      else if (k === "[" || k === "]")
        setBrushSize((s) => Math.max(2, Math.min(80, s + (k === "]" ? 4 : -4))))
      else if (k === "escape" && tool) setTool(null)
      else return
      e.preventDefault()
    }
    addEventListener("keydown", onKey)
    return () => removeEventListener("keydown", onKey)
  })

  // ---------- versions ----------

  const saveVersion = async () => {
    const pet = find(primary)
    const s = store.current
    if (!pet?.ready || !s) return
    setSavingVersion(true)
    try {
      const name = nextVersionName(
        pet.name,
        versions.map((v) => v.name)
      )
      const data = toSaved(pet, {
        id: newId(),
        petId: pet.id,
        name,
        created: Date.now(),
        thumb: thumb(pet),
      })
      const file = await s.saveVersion(data, versionFileName(name))
      versionData.current.set(file.id, data)
      setVersions((vs) => [
        { key: file.id, fileId: file.id, name, created: data.created, thumb: data.thumb },
        ...vs,
      ])
      setStatus(`Saved ${name}`)
    } catch (err) {
      setStatus(`Could not save the version: ${errText(err)}`)
    } finally {
      setSavingVersion(false)
    }
  }

  const loadVersion = async (v: VersionEntry): Promise<SavedPet | null> => {
    const known = versionData.current.get(v.key)
    if (known) return known
    const file = versionFiles.current.get(v.key)
    if (!file) return null
    const data = readPet(file).catch(() => null)
    versionData.current.set(v.key, data)
    return data
  }

  const openVersion = async (v: VersionEntry) => {
    const data = await loadVersion(v)
    if (!data) {
      setStatus(`Could not open ${v.name}`)
      return
    }
    // put it back into the pet it came from; only add a pet if that one was removed
    const host = data.petId ? find(data.petId) : null
    if (host?.ready) {
      await restoreInto(host, data)
      select(host)
      markDirty(host)
      bump()
      setStatus(`Restored ${data.name}`)
      return
    }
    const pet = await fromSaved(data)
    pet.pos = freeSpot(pets.current, boardWidth.current)
    pet.size = CARD_SIZE
    pet.z = ++zTop.current
    pets.current.push(pet)
    select(pet)
    markDirty(pet)
    markBoard()
    bump()
    setStatus(`Opened ${data.name}`)
  }

  const deleteVersion = async (v: VersionEntry) => {
    setVersions((vs) => vs.filter((o) => o.key !== v.key))
    versionData.current.delete(v.key)
    if (v.fileId && store.current) {
      try {
        await store.current.removeVersion(v.fileId)
        setStatus(`${v.name} moved to the vault's trash`)
      } catch (err) {
        setStatus(`Could not delete ${v.name}: ${errText(err)}`)
      }
    }
  }

  const exportVersions = async () => {
    const all: SavedPet[] = []
    for (const v of versions) {
      const data = await loadVersion(v)
      if (data) all.push(data)
    }
    if (all.length === 0) {
      setStatus("No saved versions to export yet")
      return
    }
    const body = JSON.stringify({
      app: APP,
      versions: all,
      board: pets.current.filter((p) => p.ready).map(spotOf),
      hideStage: stageHidden,
    })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob([body], { type: "application/json" }))
    a.download = "lowpoly-versions.json"
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    setStatus(`Exported ${all.length} version${all.length === 1 ? "" : "s"}`)
  }

  // ---------- exports ----------

  const bg = bgExport ? background : null
  const downloadEach = (make: (p: Pet) => HTMLCanvasElement, suffix: string) =>
    targets().forEach((p, i) => {
      setTimeout(() => downloadPng(withBackground(make(p), bg), `${p.name}-${suffix}.png`), i * 250)
    })

  const toggleStage = (hidden: boolean) => {
    setStageHidden(hidden)
    stageHiddenRef.current = hidden
    if (store.current) markBoard()
  }

  const readyPets = pets.current.filter((p) => p.ready)
  const canEdit = !!sel?.ready

  return (
    <Tooltip.Provider delayDuration={300}>
      <div className="grid grid-cols-1 items-start gap-3 pb-6 xl:grid-cols-[17rem_minmax(0,1fr)_18rem]">
        {/* on phones the columns come apart: the preview first, the lists last */}
        <div className="space-y-3 max-xl:contents">
          <div className="max-xl:order-1">
            <AddPhotos onFiles={addFiles} dragging={dragging} />
          </div>
          <div className="max-xl:order-5">
            <PetList
              pets={pets.current}
              selected={selected}
              rev={rev}
              onSelect={(p, add) => select(p, add)}
              onDedupe={dedupe}
            />
          </div>
          <div className="max-xl:order-6">
            <VersionList
              versions={versions}
              canSave={canEdit && !!store.current}
              saving={savingVersion}
              onSave={saveVersion}
              onExport={exportVersions}
              onOpen={openVersion}
              onDelete={deleteVersion}
            />
          </div>
          <div className="max-xl:order-2">
            <SaveLine
              loading={loading}
              save={save}
              lock={lock}
              vaultError={vaultError}
              status={status}
              onTakeOver={() => takeLock(true)}
            />
          </div>
        </div>

        <div
          className="min-w-0 space-y-3 max-xl:order-3"
          ref={(el) => {
            if (el) boardWidth.current = el.clientWidth
          }}
        >
          {stageHidden ? (
            <button type="button" onClick={() => toggleStage(false)} className={btnSoft}>
              <Eye className="size-4" aria-hidden="true" />
              Show preview
            </button>
          ) : (
            <Stage
              pet={sel}
              rev={rev}
              mode={mode}
              onMode={changeMode}
              tool={tool}
              onTool={setTool}
              colour={colour}
              onPicked={(c) => {
                setColour(c)
                setStatus(`Picked ${c}`)
              }}
              brushSize={brushSize}
              brushSoft={brushSoft}
              background={background}
              onHide={() => toggleStage(true)}
              onEdited={edited}
              onUndoCut={undoCut}
            />
          )}
          <Board
            pets={pets.current}
            selected={selected}
            background={background}
            onSelect={(p, add) => select(p, add)}
            onRemove={(p) => removePets([p])}
            onLayout={() => {
              markBoard()
              bump()
            }}
            nextZ={() => ++zTop.current}
          />
        </div>

        <div className="space-y-3 max-xl:order-4">
          <Section title="Shape">
            {SHAPE.map((s) => (
              <SliderRow
                {...s}
                key={s.key}
                value={shown[s.key]}
                onChange={(v) => setParam(s.key, v)}
              />
            ))}
          </Section>
          <Section title="Colour">
            {COLOUR.map((s) => (
              <SliderRow
                {...s}
                key={s.key}
                value={shown[s.key]}
                onChange={(v) => setParam(s.key, v)}
              />
            ))}
          </Section>
          <Section title="Paint">
            <FaceRow
              value={sel?.strokes.find((s) => s.face)?.face ?? null}
              busy={findingFace}
              disabled={!canEdit}
              onPick={(style) => {
                if (sel) void paintFace(sel, style)
              }}
            />
            <div className="flex flex-wrap gap-2">
              <ToolButton
                icon={Brush}
                label="Paint"
                title="Brush (B)"
                active={tool === "paint"}
                onClick={() => toggleTool("paint")}
              />
              <ToolButton
                icon={Eraser}
                label="Eraser"
                title="Eraser (E)"
                active={tool === "erase"}
                onClick={() => toggleTool("erase")}
              />
              <IconButton
                icon={Pipette}
                label="Eyedropper (I)"
                active={tool === "pick"}
                onClick={() => toggleTool("pick")}
              />
              <IconButton
                icon={Undo2}
                label="Undo (Ctrl+Z)"
                onClick={undoPaint}
                disabled={!sel || (sel.strokes.length === 0 && sel.paintUndo.length === 0)}
              />
              <IconButton
                icon={Trash2}
                label="Clear paint"
                onClick={clearPaint}
                disabled={!sel || sel.strokes.length === 0}
              />
            </div>
            <Swatches
              swatches={PAINT}
              value={PAINT.some((s) => s.value === colour) ? colour : null}
              onPick={pickColour}
              pickerValue={colour.startsWith("#") ? colour : "#2a1a14"}
              pickerLabel="Any colour"
            />
            <SliderRow
              label="Brush size"
              value={brushSize}
              min={2}
              max={80}
              step={1}
              format={(v) => `${v} px`}
              onChange={setBrushSize}
            />
            <SliderRow
              label="Brush softness"
              value={brushSoft}
              min={0}
              max={20}
              step={0.5}
              format={(v) => (v ? `${v} px` : "hard")}
              onChange={setBrushSoft}
            />
            <Note>Draw on the big preview. Paint stays inside the silhouette.</Note>
          </Section>
          <Section title="Finish">
            {FINISH.map((s) => (
              <SliderRow
                {...s}
                key={s.key}
                value={shown[s.key]}
                onChange={(v) => setParam(s.key, v)}
              />
            ))}
            <div className="space-y-2">
              <p className="text-gc-ink text-sm">Background</p>
              <Swatches
                swatches={BACKGROUNDS}
                value={BACKGROUNDS.some((s) => s.value === background) ? background : null}
                onPick={setBackground}
                pickerValue={background}
                pickerLabel="Any background colour"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-gc-ink text-sm">
              <input
                type="checkbox"
                checked={bgExport}
                onChange={(e) => setBgExport(e.target.checked)}
                className="size-4 rounded accent-gc-ink"
              />
              Include background in downloads
            </label>
          </Section>
          <Section title="Export">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => downloadEach(trimmed, "lowpoly")}
                className={btn}
              >
                <Download className="size-4" aria-hidden="true" />
                PNG
              </button>
              <button
                type="button"
                disabled={readyPets.length === 0}
                onClick={() =>
                  downloadPng(withBackground(sheet(readyPets), bg), "lowpoly-pets-sheet.png")
                }
                className={btn}
              >
                <LayoutGrid className="size-4" aria-hidden="true" />
                Sheet
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => downloadEach((p) => outlined(trimmed(p), 34), "sticker")}
                className={btn}
              >
                <Sticker className="size-4" aria-hidden="true" />
                Sticker
              </button>
            </div>
            <Note>
              Transparent PNGs. The sheet lays every pet out on one canvas, as on the board.
            </Note>
          </Section>
        </div>
      </div>
    </Tooltip.Provider>
  )
}

function SaveLine({
  loading,
  save,
  lock,
  vaultError,
  status,
  onTakeOver,
}: Readonly<{
  loading: boolean
  save: SaveState | null
  lock: Lock
  vaultError: string | null
  status: string
  onTakeOver: () => void
}>) {
  if (vaultError)
    return (
      <ErrorNote>
        Couldn&apos;t open your vault ({vaultError}), so changes here won&apos;t be saved.
      </ErrorNote>
    )
  return (
    <div className="space-y-2 px-1 text-gc-faint text-xs">
      {lock === "elsewhere" || lock === "lost" ? (
        <div className="space-y-2 rounded-lg bg-gc-surface p-3 text-gc-ink text-sm">
          <p>
            {lock === "lost"
              ? "Low Poly Pets was opened in another tab, so this tab stopped saving."
              : "Low Poly Pets is open in another tab. Changes here won't be saved."}
          </p>
          <button type="button" onClick={onTakeOver} className={btn}>
            Save from this tab instead
          </button>
        </div>
      ) : (
        <p>
          {loading
            ? "Opening your pets…"
            : save?.kind === "saving"
              ? "Saving to your vault…"
              : save?.kind === "failed"
                ? `Couldn't save: ${save.error}`
                : "Pets save to your vault, in the Low Poly Pets folder."}
        </p>
      )}
      {status && <p className="text-gc-ink">{status}</p>}
    </div>
  )
}
