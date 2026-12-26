"use client"

import type { JackboxPack } from "@cnet/core/jackbox/packs"
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react"
import { Spinner } from "@/components/Spinner"
import css from "./bookcase.module.css"
import {
  type BoxLook,
  type Cubby,
  contrast,
  layoutShelf,
  type Motif,
  type Placed,
  titleSize,
} from "./bookcase-layout"

type Props = {
  packs: readonly JackboxPack[]
  /** Installed pack ids, or null while the machine has not answered yet. */
  installed: Set<string> | null
  loaded: string | null
  /** The loaded pack while it is in the air: a box that lies in a stack keeps its place. */
  airborne?: string | null
  disabled: boolean
  busy: string | null
  onStart: (pack: JackboxPack) => void
}

/** Marks a box's place on the shelf, so its flight to the console and back finds it. */
export const SLOT_ATTR = "data-jbx-slot"

export function Bookcase({
  packs,
  installed,
  loaded,
  airborne = null,
  disabled,
  busy,
  onStart,
}: Readonly<Props>) {
  const cubbies = layoutShelf(packs, loaded, airborne)
  return (
    <div className={css.unit}>
      {cubbies.map((cubby) => (
        <CubbyView
          key={cubby.standing[0]?.pack.id ?? "empty"}
          cubby={cubby}
          installed={installed}
          disabled={disabled}
          busy={busy}
          onStart={onStart}
        />
      ))}
    </div>
  )
}

function CubbyView({
  cubby,
  installed,
  disabled,
  busy,
  onStart,
}: Readonly<{
  cubby: Cubby
  installed: Set<string> | null
  disabled: boolean
  busy: string | null
  onStart: (pack: JackboxPack) => void
}>) {
  const common = { installed, disabled, busy, onStart }
  return (
    <div className={css.cubby}>
      <span className={css.wallLeft} aria-hidden="true" />
      <span className={css.wallRight} aria-hidden="true" />
      <span className={css.floor} aria-hidden="true" />
      <ul className={css.row}>
        {cubby.standing.map((placed) => (
          <li
            key={placed.pack.id}
            className={css.slot}
            {...{ [SLOT_ATTR]: placed.pack.id }}
            style={
              {
                width: `${placed.look.width}cqi`,
                height: `${placed.look.height}cqi`,
                marginLeft: placed.before ? `${placed.before}cqi` : undefined,
                "--lean": `${placed.lean}deg`,
                "--pivot": placed.pivot,
              } as CSSProperties
            }
          >
            <PackBox placed={placed} {...common} />
          </li>
        ))}
        {cubby.lying.length > 0 && (
          <li className={css.stackSlot}>
            <ul className={`${css.stack} ${css.lying}`}>
              {cubby.lying.map((placed) => (
                <li
                  key={placed.pack.id}
                  className={css.lyingSlot}
                  {...{ [SLOT_ATTR]: placed.pack.id }}
                  style={{ height: `${placed.look.width * 0.92}cqi` }}
                >
                  {/* A box in the air has only its room here; nothing is drawn in it. */}
                  {placed.pose === "lie" && <PackBox placed={placed} {...common} />}
                </li>
              ))}
            </ul>
          </li>
        )}
      </ul>
    </div>
  )
}

function PackBox({
  placed,
  installed,
  disabled,
  busy,
  onStart,
}: Readonly<{
  placed: Placed
  installed: Set<string> | null
  disabled: boolean
  busy: string | null
  onStart: (pack: JackboxPack) => void
}>) {
  const { pack, look, pose } = placed
  if (pose === "gap") {
    return (
      <span className={css.gap}>
        <span className="sr-only">{pack.title}, in the machine</span>
      </span>
    )
  }
  const missing = installed !== null && !installed.has(pack.id)
  const starting = busy === `start:${pack.id}`
  const art = <BoxArt look={look} />
  return (
    <button
      type="button"
      className={`${css.button} ${missing ? css.ghost : ""}`}
      onClick={() => onStart(pack)}
      disabled={disabled || missing}
      data-starting={starting}
      aria-label={missing ? `${pack.title}, not installed` : `Start ${pack.title}`}
    >
      <span className={css.tag} aria-hidden="true">
        {starting && <Spinner size={12} className="text-gc-paper" />}
        {pack.title}
      </span>
      {pose === "lie" ? (
        <span className={css.turned} style={{ width: `${look.width * 0.92}cqi`, height: "52cqi" }}>
          {art}
        </span>
      ) : (
        <span className="block h-full w-full">{art}</span>
      )}
    </button>
  )
}

/* Traces that would not load: their boxes are drawn from then on, on the shelf and in the air. */
const failedFaces = new Set<string>()

/** One box, spine out. Sized by its parent; everything inside scales with it. */
export function BoxArt({ look }: Readonly<{ look: BoxLook }>) {
  const [, setFailures] = useState(0)
  const art = look.face?.art
  const fail = useCallback(() => {
    if (!art) return
    failedFaces.add(art)
    setFailures((n) => n + 1)
  }, [art])
  if (look.face && !failedFaces.has(look.face.art)) {
    return <TracedBox look={look} onFail={fail} />
  }
  return <DrawnBox look={look} />
}

/*
 * The box wearing its traced cover (box-face.ts): the trace fills the face down to the foot,
 * which keeps the number on its badge, in the cover's colours. The trace is an SVG drawn as an
 * image, cropped to the face (the face's shape varies a little from box to box). The face is
 * the trace's own colour until it comes.
 */
function TracedBox({ look, onFail }: Readonly<{ look: BoxLook; onFail: () => void }>) {
  const face = look.face
  const img = useRef<HTMLImageElement>(null)
  // An image that failed before the page hydrated fired its error to nobody: look once mounted.
  useEffect(() => {
    const el = img.current
    if (el?.complete && el.naturalWidth === 0) onFail()
  }, [onFail])
  if (!face) return null
  const ink =
    contrast(face.badge, "#141414") > contrast(face.badge, "#ffffff") ? "#141414" : "#ffffff"
  const style = {
    "--bg": face.bg,
    "--foot": face.foot,
    "--badge-bg": face.badge,
    "--badge-ink": ink,
    "--top": look.top,
    "--sheen": look.sheen,
  } as CSSProperties
  return (
    <span className={css.box} style={style} aria-hidden="true" data-face="traced">
      <span className={css.top} />
      <span className={css.face}>
        <span className={css.trace}>
          {/* biome-ignore lint/performance/noImgElement: a static SVG, which next/image would only pass through */}
          <img
            ref={img}
            src={face.art}
            alt=""
            decoding="async"
            loading="lazy"
            draggable={false}
            onError={onFail}
          />
        </span>
        <span className={css.foot}>
          <span className={css.badge}>{look.badge}</span>
          <span className={css.barcode} />
        </span>
        <span className={css.sheen} />
      </span>
    </span>
  )
}

/* The box drawn in code: every pack without a trace, and one whose trace would not load. */
function DrawnBox({ look }: Readonly<{ look: BoxLook }>) {
  const { palette } = look
  const mainChars = look.main.length
  const style = {
    "--bg": palette.bg,
    "--ink": palette.ink,
    "--accent": palette.accent,
    "--shade": palette.shade,
    "--foot": look.foot,
    "--badge-bg": look.badgeBg,
    "--badge-ink": look.badgeInk,
    "--top": look.top,
    "--sheen": look.sheen,
    "--title-size": titleSize(mainChars, look.sub ? 58 : 76, look.numeral ? 50 : 62),
    "--numeral-width": `${(look.numeral?.length ?? 1) > 1 ? 56 : 86}cqw`,
    "--sub-size": titleSize(look.sub?.length ?? 1, 24, look.numeral ? 46 : 58),
  } as CSSProperties
  return (
    <span className={css.box} style={style} aria-hidden="true">
      <span className={css.top} />
      <span className={css.face}>
        {look.pattern !== "none" && <span className={css.pattern} data-pattern={look.pattern} />}
        <span className={css.strip} data-strip={look.strip}>
          <Emblem />
          <span className={css.publisher}>C-NET</span>
        </span>
        <span className={css.titleArea}>
          <span className={css.title}>{look.main}</span>
          {look.sub && <span className={css.sub}>{look.sub}</span>}
        </span>
        {look.numeral && <span className={css.numeral}>{look.numeral}</span>}
        <span className={css.motif}>
          <MotifArt motif={look.motif} />
        </span>
        <span className={css.foot}>
          <span className={css.badge}>{look.badge}</span>
          <span className={css.barcode} />
        </span>
        <span className={css.sheen} />
      </span>
    </span>
  )
}

/** A made-up publisher mark: a disc cut by a bar. */
function Emblem() {
  return (
    <svg viewBox="0 0 24 14" fill="currentColor" aria-hidden="true">
      <circle cx="7" cy="7" r="6" />
      <rect x="11" y="4.5" width="12" height="5" rx="1" />
      <circle cx="7" cy="7" r="2.4" fill="var(--bg)" />
    </svg>
  )
}

function MotifArt({ motif }: Readonly<{ motif: Motif }>) {
  const stroke = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 3,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  } as const
  switch (motif) {
    case "rings":
      return (
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="16" {...stroke} />
          <circle cx="20" cy="20" r="9" {...stroke} />
          <circle cx="20" cy="20" r="3" fill="currentColor" />
        </svg>
      )
    case "zigzag":
      return (
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <polyline points="3,14 11,6 19,14 27,6 37,14" {...stroke} />
          <polyline points="3,30 11,22 19,30 27,22 37,30" {...stroke} />
        </svg>
      )
    case "dots":
      return (
        <svg viewBox="0 0 40 40" aria-hidden="true" fill="currentColor">
          {[8, 20, 32].flatMap((x) =>
            [8, 20, 32].map((y) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r={(x + y) % 24 ? 4 : 6} />
            ))
          )}
        </svg>
      )
    case "bolt":
      return (
        <svg viewBox="0 0 40 40" aria-hidden="true" fill="currentColor">
          <polygon points="23,2 7,23 18,23 14,38 33,15 21,15" />
        </svg>
      )
    case "spark":
      return (
        <svg viewBox="0 0 40 40" aria-hidden="true" fill="currentColor">
          <path d="M20 2 C22 14 26 18 38 20 C26 22 22 26 20 38 C18 26 14 22 2 20 C14 18 18 14 20 2Z" />
        </svg>
      )
    case "squares":
      return (
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <rect x="6" y="6" width="18" height="18" fill="currentColor" />
          <rect x="16" y="16" width="18" height="18" {...stroke} />
        </svg>
      )
    case "wave":
      return (
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <path d="M2 12 Q11 2 20 12 T38 12" {...stroke} />
          <path d="M2 22 Q11 12 20 22 T38 22" {...stroke} />
          <path d="M2 32 Q11 22 20 32 T38 32" {...stroke} />
        </svg>
      )
    case "peaks":
      return (
        <svg viewBox="0 0 40 40" aria-hidden="true" fill="currentColor">
          <polygon points="2,36 14,10 26,36" />
          <polygon points="16,36 28,16 38,36" opacity="0.6" />
        </svg>
      )
  }
}
