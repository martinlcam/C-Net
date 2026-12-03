"use client"

import { motion } from "framer-motion"
import { X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { CARD_SIZE, type Pet } from "@/lib/lowpoly/engine"
import { SNAP } from "../../../_components/dash-page"

type Props = {
  pets: Pet[]
  selected: string[]
  background: string
  onSelect: (pet: Pet, add: boolean) => void
  onRemove: (pet: Pet) => void
  /** A pet was moved, resized or brought to the front. */
  onLayout: () => void
  nextZ: () => number
}

/** Shows a canvas that lives outside React (the pet's own rendered canvas). */
function CanvasHost({ canvas }: Readonly<{ canvas: HTMLCanvasElement }>) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    canvas.className = "pointer-events-none max-h-[84%] max-w-[84%]"
    el.appendChild(canvas)
    return () => {
      if (canvas.parentElement === el) el.removeChild(canvas)
    }
  }, [canvas])
  return <div ref={box} className="absolute inset-0 grid place-items-center" />
}

function Card({
  pet,
  selected,
  scale,
  onSelect,
  onRemove,
  onLayout,
  nextZ,
}: Readonly<
  Omit<Props, "pets" | "selected" | "background"> & { pet: Pet; selected: boolean; scale: number }
>) {
  const el = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; l: number; t: number; moved: boolean } | null>(null)
  const resize = useRef<{ x: number; y: number; z: number } | null>(null)

  const place = () => {
    const c = el.current
    if (!c) return
    c.style.left = `${pet.pos[0]}px`
    c.style.top = `${pet.pos[1]}px`
    c.style.width = c.style.height = `${pet.size}px`
    c.style.zIndex = String(pet.z)
  }

  return (
    <motion.div
      ref={el}
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2, ease: SNAP }}
      data-sel={selected}
      style={{
        left: pet.pos[0],
        top: pet.pos[1],
        width: pet.size,
        height: pet.size,
        zIndex: pet.z,
      }}
      className="group absolute cursor-grab touch-none select-none rounded-lg active:cursor-grabbing"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("[data-handle]")) return
        e.currentTarget.setPointerCapture(e.pointerId)
        pet.z = nextZ()
        place()
        drag.current = { x: e.clientX, y: e.clientY, l: pet.pos[0], t: pet.pos[1], moved: false }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        const dx = (e.clientX - d.x) / scale
        const dy = (e.clientY - d.y) / scale
        if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true
        pet.pos = [d.l + dx, d.t + dy]
        place()
      }}
      onPointerUp={(e) => {
        const d = drag.current
        drag.current = null
        if (!d) return
        if (!d.moved && pet.ready) onSelect(pet, e.shiftKey || e.metaKey)
        onLayout()
      }}
    >
      {pet.ready ? (
        <CanvasHost canvas={pet.canvas} />
      ) : (
        <div className="absolute inset-0 grid place-items-center p-3.5 text-center text-gc-faint text-xs">
          {pet.error ? `Could not cut this one out: ${pet.error}` : "Removing background…"}
        </div>
      )}
      <button
        type="button"
        data-handle
        title="Remove"
        aria-label={`Remove ${pet.name}`}
        onClick={() => onRemove(pet)}
        className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-gc-paper text-gc-ink opacity-0 shadow-[0_1px_2px_rgb(0_0_0/0.12)] transition-opacity duration-150 ease-snap focus-visible:opacity-100 group-hover:opacity-100 max-md:group-data-[sel=true]:opacity-80"
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
      <span
        data-handle
        title="Drag to resize"
        onPointerDown={(e) => {
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          resize.current = { x: e.clientX, y: e.clientY, z: pet.size }
        }}
        onPointerMove={(e) => {
          const r = resize.current
          if (!r) return
          const grow = Math.max(e.clientX - r.x, e.clientY - r.y) / scale
          pet.size = Math.max(60, Math.min(900, r.z + grow))
          place()
        }}
        onPointerUp={() => {
          if (!resize.current) return
          resize.current = null
          onLayout()
        }}
        className={`absolute right-1 bottom-1 size-3.5 cursor-nwse-resize rounded-br-md border-gc-violet border-r-2 border-b-2 transition-opacity duration-150 ease-snap group-hover:opacity-80 max-md:size-5 ${selected ? "opacity-80" : "opacity-0"}`}
      />
      <span
        aria-hidden="true"
        className={`absolute bottom-1 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-gc-blue transition-opacity duration-150 ease-snap ${selected ? "opacity-70" : "opacity-0"}`}
      />
    </motion.div>
  )
}

/** The board: pets as stickers you drag, resize and arrange. */
export function Board({ pets, selected, background, ...actions }: Readonly<Props>) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(900)
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // phones get a board that hugs its stickers; wide screens keep room to spread out
  let height = width < 760 ? 0 : 520
  let right = 0
  for (const p of pets) {
    height = Math.max(height, p.pos[1] + p.size + 40)
    right = Math.max(right, p.pos[0] + p.size)
  }
  // on phones, shrink the board so a desktop layout of stickers fits the screen width
  const scale = width < 760 && right > width ? Math.max(0.4, width / (right + 16)) : 1

  return (
    <div
      ref={wrap}
      style={{ background: `color-mix(in srgb, ${background} 70%, #fff)` }}
      className="relative overflow-hidden rounded-lg transition-colors duration-200 ease-snap"
    >
      <div
        className="relative origin-top-left"
        style={{
          height: height * scale,
          minHeight: width < 760 ? 240 : 520,
        }}
      >
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{
            transform: scale === 1 ? undefined : `scale(${scale})`,
            width: width / scale,
            height,
          }}
        >
          {pets.map((pet) => (
            <Card
              key={pet.id}
              pet={pet}
              selected={selected.includes(pet.id)}
              scale={scale}
              {...actions}
            />
          ))}
        </div>
      </div>
      {pets.length === 0 && (
        <p className="pointer-events-none absolute bottom-3 left-4 text-gc-faint text-xs">
          Drop photos of your pet anywhere on this page.
        </p>
      )}
    </div>
  )
}

/** A free spot on the board for a new pet, in rows of 200px like the original. */
export function freeSpot(pets: Pet[], boardWidth: number): [number, number] {
  const per = Math.max(1, Math.floor((boardWidth - 20) / 200))
  for (let n = 0; n < 500; n++) {
    const p: [number, number] = [16 + (n % per) * 200, 16 + Math.floor(n / per) * 200]
    if (!pets.some((o) => Math.abs(o.pos[0] - p[0]) < 120 && Math.abs(o.pos[1] - p[1]) < 120))
      return p
  }
  return [16, 16]
}

export { CARD_SIZE }
