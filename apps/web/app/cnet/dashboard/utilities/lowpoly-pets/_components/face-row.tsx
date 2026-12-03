"use client"

import { Ban } from "lucide-react"
import type { FaceStyle } from "@/lib/lowpoly/face"
import { FACE_KITS } from "@/lib/lowpoly/face-kit"
import { btn, btnOn } from "./styles"

// like btn / btnOn, but tall enough for the face picture
const faceBtn = (on: boolean) =>
  `inline-flex items-center gap-2 rounded-lg py-1 pr-3 pl-1 text-sm transition-colors duration-150 ease-snap disabled:pointer-events-none disabled:opacity-40 ${on ? "bg-gc-ink text-gc-paper hover:bg-gc-ink/85" : "bg-gc-paper text-gc-ink hover:bg-gc-surface-hover"}`

type Props = {
  /** The style on the selected pet now, or null when it has no painted-on face. */
  value: FaceStyle | null
  busy: boolean
  disabled: boolean
  onPick: (style: FaceStyle | null) => void
}

/** Paint one of @jeanxcrj's three faces onto the selected pet, or take the face off. */
export function FaceRow({ value, busy, disabled, onPick }: Readonly<Props>) {
  return (
    <div className="space-y-2">
      <p className="text-gc-ink text-sm">Face</p>
      <div className="flex flex-wrap gap-2">
        {FACE_KITS.map((kit) => (
          <button
            key={kit.style}
            type="button"
            aria-pressed={value === kit.style}
            disabled={disabled || busy}
            onClick={() => onPick(kit.style)}
            className={faceBtn(value === kit.style)}
          >
            {/* biome-ignore lint/performance/noImgElement: a tiny PNG kept in the kit as a data URL, which next/image would not optimise */}
            <img src={kit.thumb.picture} alt="" className="size-10 rounded-md object-cover" />
            {kit.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={value === null}
          disabled={disabled || busy}
          onClick={() => onPick(null)}
          className={value === null ? btnOn : btn}
        >
          <Ban className="size-4" aria-hidden="true" />
          No face
        </button>
      </div>
    </div>
  )
}
