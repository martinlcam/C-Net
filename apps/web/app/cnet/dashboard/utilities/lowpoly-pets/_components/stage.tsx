"use client"

import { AnimatePresence, motion } from "framer-motion"
import {
  CircleMinus,
  CirclePlus,
  EyeOff,
  Minus,
  Pencil,
  Plus,
  Scan,
  Scissors,
  Sparkles,
  Sticker,
  Undo2,
} from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import {
  drawCutView,
  drawPhoto,
  drawSticker,
  type Pet,
  render,
  stampCut,
} from "@/lib/lowpoly/engine"
import type { Stroke } from "@/lib/lowpoly/saved"
import { SNAP } from "../../../_components/dash-page"
import { Segmented } from "../../_components/tool-card"
import { IconButton } from "./controls"
import { btn, btnOn } from "./styles"

export type Mode = "edit" | "cut" | "sticker"
export type Tool = "paint" | "erase" | "pick" | null

type Props = {
  pet: Pet | null
  /** Changes whenever the pet was drawn again, so the preview follows. */
  rev: number
  mode: Mode
  onMode: (mode: Mode) => void
  tool: Tool
  onTool: (tool: Tool) => void
  colour: string
  onPicked: (colour: string) => void
  brushSize: number
  brushSoft: number
  background: string
  onHide: () => void
  /** A stroke or a cut-out change has finished. */
  onEdited: (pet: Pet) => void
  onUndoCut: () => void
}

const MODES = [
  { id: "edit" as const, label: "Edit", icon: Pencil },
  { id: "cut" as const, label: "Cut-out", icon: Scissors },
  { id: "sticker" as const, label: "Sticker", icon: Sticker },
]

export function Stage({
  pet,
  rev,
  mode,
  onMode,
  tool,
  onTool,
  colour,
  onPicked,
  brushSize,
  brushSoft,
  background,
  onHide,
  onEdited,
  onUndoCut,
}: Readonly<Props>) {
  const stageRef = useRef<HTMLDivElement>(null)
  const bigRef = useRef<HTMLCanvasElement>(null)
  const refRef = useRef<HTMLCanvasElement>(null)
  const stkRef = useRef<HTMLCanvasElement>(null)
  const view = useRef({ zoom: 1, panX: 0, panY: 0 })
  const tilt = useRef<[number, number]>([0.3, 0.2])
  const [zoomed, setZoomed] = useState(false)
  const [showPhoto, setShowPhoto] = useState(false)
  const [shiny, setShiny] = useState(false)
  const [cutTool, setCutTool] = useState<"keep" | "remove">("keep")
  const [cutSize, setCutSize] = useState(36)
  const [space, setSpace] = useState(false)
  const split = showPhoto && mode === "edit"

  // size and place the canvases by hand: CSS auto-sizing collapsed them to nothing
  const placeCanvases = useCallback(() => {
    const stage = stageRef.current
    const big = bigRef.current
    if (!stage || !big) return
    const sr = stage.getBoundingClientRect()
    if (!sr.width) return
    const { zoom, panX, panY } = view.current
    // the picture sits below the toolbar, which grows to two or three rows on a phone
    const bar = stage.querySelector<HTMLElement>("[data-toolbar]")
    const top = bar ? bar.offsetTop + bar.offsetHeight + 8 : 60
    const room = sr.height - top - 12
    const boxW = (split ? sr.width / 2 : sr.width) * 0.9 * zoom
    const boxH = room * zoom
    setZoomed(zoom > 1.01)
    const place = (cv: HTMLCanvasElement, cx: number) => {
      if (!cv.width || !cv.height) return
      const k = Math.min(boxW / cv.width, boxH / cv.height)
      const w = cv.width * k
      const h = cv.height * k
      Object.assign(cv.style, {
        width: `${w}px`,
        height: `${h}px`,
        left: `${cx + panX - w / 2}px`,
        top: `${top + room / 2 + panY - h / 2}px`,
      })
    }
    place(big, split ? sr.width * 0.25 : sr.width / 2)
    if (split && refRef.current) place(refRef.current, sr.width * 0.75)
  }, [split])

  const drawBig = useCallback(() => {
    const big = bigRef.current
    if (!pet?.ready || !big) return
    if (mode === "cut") drawCutView(pet, big)
    else {
      if (!pet.canvas.width) render(pet)
      big.width = pet.canvas.width
      big.height = pet.canvas.height
      big.getContext("2d")?.drawImage(pet.canvas, 0, 0)
    }
    placeCanvases()
  }, [pet, mode, placeCanvases])

  const drawStk = useCallback(() => {
    const stage = stageRef.current
    const out = stkRef.current
    if (mode !== "sticker" || !pet?.ready || !stage || !out) return
    drawSticker(pet, out, shiny, tilt.current)
    const sr = stage.getBoundingClientRect()
    const z = Math.min(view.current.zoom, 1.4)
    const k = Math.min((sr.width * 0.8 * z) / out.width, ((sr.height - 90) * z) / out.height)
    Object.assign(out.style, {
      width: `${out.width * k}px`,
      height: `${out.height * k}px`,
      left: `${(sr.width - out.width * k) / 2}px`,
      top: `${(sr.height - out.height * k) / 2 + 16}px`,
    })
  }, [pet, mode, shiny])

  // biome-ignore lint/correctness/useExhaustiveDependencies: rev means the pet was drawn again
  useEffect(() => {
    if (pet?.ready && split && refRef.current) drawPhoto(pet, refRef.current)
    if (mode === "sticker") drawStk()
    else drawBig()
  }, [pet, rev, mode, split, drawBig, drawStk])

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const ro = new ResizeObserver(() => {
      placeCanvases()
      drawStk()
    })
    ro.observe(stage)
    return () => ro.disconnect()
  }, [placeCanvases, drawStk])

  const setZoom = useCallback((z: number, px?: number, py?: number) => {
    const v = view.current
    const nz = Math.min(12, Math.max(0.25, z))
    const stage = stageRef.current
    if (px != null && py != null && stage) {
      // keep the point under the cursor still
      const sr = stage.getBoundingClientRect()
      const cx = sr.width / 2
      const cy = sr.height / 2 + 24
      v.panX = (v.panX + cx - px) * (nz / v.zoom) - cx + px
      v.panY = (v.panY + cy - py) * (nz / v.zoom) - cy + py
    } else {
      v.panX *= nz / v.zoom
      v.panY *= nz / v.zoom
    }
    v.zoom = nz
    if (v.zoom <= 1) {
      v.panX = 0
      v.panY = 0
    }
  }, [])

  const zoomBy = (d: -1 | 0 | 1) => {
    if (d === 0) view.current = { zoom: 1, panX: 0, panY: 0 }
    else setZoom(view.current.zoom * (d > 0 ? 1.4 : 1 / 1.4))
    placeCanvases()
    drawStk()
  }

  // pinch or Ctrl+scroll zooms; two-finger scroll pans once zoomed in
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const onWheel = (e: WheelEvent) => {
      if (mode === "sticker") return
      const sr = stage.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        setZoom(
          view.current.zoom * Math.exp(-e.deltaY * 0.01),
          e.clientX - sr.left,
          e.clientY - sr.top
        )
        placeCanvases()
      } else if (view.current.zoom > 1.01) {
        e.preventDefault()
        view.current.panX -= e.deltaX
        view.current.panY -= e.deltaY
        placeCanvases()
      }
    }
    stage.addEventListener("wheel", onWheel, { passive: false })
    return () => stage.removeEventListener("wheel", onWheel)
  }, [mode, setZoom, placeCanvases])

  // hold Space and drag to move around
  useEffect(() => {
    const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? "")
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !typing()) {
        setSpace(true)
        e.preventDefault()
      }
    }
    const up = (e: KeyboardEvent) => e.code === "Space" && setSpace(false)
    addEventListener("keydown", down)
    addEventListener("keyup", up)
    return () => {
      removeEventListener("keydown", down)
      removeEventListener("keyup", up)
    }
  }, [])

  const panning = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  const onStageDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, input, label, [data-toolbar]")) return
    const free =
      space || e.button === 1 || (mode === "edit" && !tool) || e.target === stageRef.current
    if (!free || mode === "sticker") return
    panning.current = { x: e.clientX, y: e.clientY, px: view.current.panX, py: view.current.panY }
    stageRef.current?.setPointerCapture(e.pointerId)
    e.stopPropagation()
  }
  const onStageMove = (e: React.PointerEvent) => {
    if (mode === "sticker") {
      const r = stageRef.current?.getBoundingClientRect()
      if (!r) return
      tilt.current = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]
      if (shiny && !raf.current)
        raf.current = requestAnimationFrame(() => {
          raf.current = 0
          drawStk()
        })
      return
    }
    const p = panning.current
    if (!p) return
    view.current.panX = p.px + e.clientX - p.x
    view.current.panY = p.py + e.clientY - p.y
    placeCanvases()
  }
  const raf = useRef(0)

  const toWork = (e: React.PointerEvent): [number, number] => {
    const r = (bigRef.current as HTMLCanvasElement).getBoundingClientRect()
    const p = pet as Pet
    return [((e.clientX - r.left) / r.width) * p.w, ((e.clientY - r.top) / r.height) * p.h]
  }
  const stroke = useRef<Stroke | null>(null)
  const cutting = useRef(false)

  const cutAt = (e: React.PointerEvent) => {
    const p = pet as Pet
    const big = bigRef.current as HTMLCanvasElement
    const [cx, cy] = toWork(e)
    const r = (cutSize * p.w) / big.getBoundingClientRect().width / 2
    stampCut(p, cx, cy, r, cutTool === "keep")
    drawCutView(p, big)
  }

  const onBigDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pet?.ready) return
    const big = e.currentTarget
    if (mode === "cut") {
      big.setPointerCapture(e.pointerId)
      pet.cutUndo.push(pet.alphaEdit.slice())
      cutting.current = true
      cutAt(e)
      return
    }
    if (mode !== "edit" || !tool) return
    if (tool === "pick") {
      // sample the pet under the cursor, then go back to the brush
      const r = big.getBoundingClientRect()
      const px = Math.floor(((e.clientX - r.left) / r.width) * big.width)
      const py = Math.floor(((e.clientY - r.top) / r.height) * big.height)
      const d = big.getContext("2d")?.getImageData(px, py, 1, 1).data
      if (d && d[3] > 10) {
        onPicked(`#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`)
      }
      onTool("paint")
      return
    }
    big.setPointerCapture(e.pointerId)
    // brush size is in screen pixels; strokes are kept in work units
    const k = pet.w / big.getBoundingClientRect().width
    stroke.current = {
      pts: [toWork(e)],
      size: brushSize * k,
      soft: brushSoft * k,
      color: colour,
      erase: tool === "erase",
    }
    pet.strokes.push(stroke.current)
    render(pet)
    drawBig()
  }
  const onBigMove = (e: React.PointerEvent) => {
    if (!pet) return
    if (cutting.current) return cutAt(e)
    if (!stroke.current) return
    stroke.current.pts.push(toWork(e))
    render(pet)
    drawBig()
  }
  const onBigUp = () => {
    if (!pet) return
    if (stroke.current) {
      stroke.current = null
      onEdited(pet)
    }
    if (cutting.current) {
      cutting.current = false
      onEdited(pet)
    }
  }

  const cursor =
    mode === "cut"
      ? "cursor-crosshair"
      : tool === "pick"
        ? "cursor-copy"
        : tool && !space
          ? "cursor-crosshair"
          : space || zoomed
            ? "cursor-grab"
            : ""

  return (
    <div
      ref={stageRef}
      onPointerDownCapture={onStageDown}
      onPointerMove={onStageMove}
      onPointerUp={() => {
        panning.current = null
      }}
      onPointerCancel={() => {
        panning.current = null
      }}
      style={{ background }}
      className="relative h-[min(62vh,640px)] overflow-hidden rounded-lg transition-colors duration-200 ease-snap max-md:h-[min(66vh,540px)]"
    >
      <canvas
        ref={bigRef}
        hidden={!pet?.ready || mode === "sticker"}
        onPointerDown={onBigDown}
        onPointerMove={onBigMove}
        onPointerUp={onBigUp}
        onPointerCancel={onBigUp}
        className={`absolute touch-none ${cursor}`}
      />
      <canvas
        ref={refRef}
        hidden={!pet?.ready || !split}
        className="pointer-events-none absolute rounded-lg opacity-95"
      />
      <AnimatePresence>
        {mode === "sticker" && pet?.ready && (
          <motion.div
            key="chat"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: SNAP }}
            className="absolute inset-0 bg-white"
          >
            <canvas ref={stkRef} className="pointer-events-none absolute" />
          </motion.div>
        )}
      </AnimatePresence>
      {!pet?.ready && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-gc-faint text-sm">
          <p>
            Your pets show up here.
            <br />
            The first photo takes a little longer while the background remover loads.
          </p>
        </div>
      )}

      <div data-toolbar className="absolute inset-x-3 top-3 flex flex-wrap items-start gap-2">
        {/* on phones the modes take a row of their own, above the smaller buttons */}
        <Segmented
          label="Preview mode"
          options={MODES}
          value={mode}
          onChange={onMode}
          className="order-last max-md:order-first max-md:w-full [&>button]:max-md:flex-1"
        />
        <button type="button" onClick={onHide} className={btn}>
          <EyeOff className="size-4" aria-hidden="true" />
          <span>
            Hide<span className="max-sm:hidden"> preview</span>
          </span>
        </button>
        <div className="flex gap-1 rounded-lg bg-gc-paper p-1">
          {(
            [
              [-1, Minus, "Smaller"],
              [0, Scan, "Fit"],
              [1, Plus, "Bigger"],
            ] as const
          ).map(([d, Icon, label]) => (
            <button
              key={label}
              type="button"
              title={label}
              aria-label={label}
              onClick={() => zoomBy(d)}
              className="grid size-7 place-items-center rounded-md text-gc-ink transition-colors duration-150 ease-snap hover:bg-gc-surface-hover"
            >
              <Icon className="size-4" aria-hidden="true" />
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {mode === "edit" && (
            <button
              type="button"
              aria-pressed={showPhoto}
              onClick={() => setShowPhoto((v) => !v)}
              title="Show the original photo next to the pet"
              className={btn}
            >
              <span
                className={`relative h-4 w-7 rounded-full transition-colors duration-150 ease-snap ${showPhoto ? "bg-gc-ink" : "bg-gc-surface-hover"}`}
              >
                <span
                  className={`absolute top-0.5 size-3 rounded-full bg-gc-paper transition-[left] duration-150 ease-snap ${showPhoto ? "left-3.5" : "left-0.5"}`}
                />
              </span>
              Photo
            </button>
          )}
          {mode === "sticker" && (
            <button
              type="button"
              aria-pressed={shiny}
              onClick={() => setShiny((v) => !v)}
              className={shiny ? btnOn : btn}
            >
              <Sparkles className="size-4" aria-hidden="true" />
              Shiny
            </button>
          )}
        </div>
        {mode === "cut" && (
          <div className="order-last flex w-full flex-wrap items-center gap-3">
            <Segmented
              label="Cut-out brush"
              options={[
                { id: "keep" as const, label: "Keep", icon: CirclePlus },
                { id: "remove" as const, label: "Remove", icon: CircleMinus },
              ]}
              value={cutTool}
              onChange={setCutTool}
            />
            <label className="flex items-center gap-2 rounded-lg bg-gc-paper px-3 py-2 text-gc-ink text-sm">
              Brush
              <input
                type="range"
                min={4}
                max={120}
                value={cutSize}
                onChange={(e) => setCutSize(Number(e.target.value))}
                className="w-24 accent-gc-ink"
              />
            </label>
            <IconButton icon={Undo2} label="Undo" onClick={onUndoCut} />
            <span className="rounded-lg bg-gc-paper/80 px-2 py-1 text-gc-faint text-xs max-md:hidden">
              Paint over the photo. Purple areas are cut away.
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
