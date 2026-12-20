"use client"

import { useEffect, useRef } from "react"

type Line = {
  top: number
  text: string
  size: number
  color: string
  bold?: boolean
  href?: string
}

/*
 * MonkSynth's info overlay (cpp/src/info_view.cpp and overlay_view.cpp): its dark sheet, gold
 * rule, lines and close button at the same places. The version line names this port, and the
 * section that opens a themes folder on the desktop credits Delay Lama instead.
 */
const LINES: Line[] = [
  { top: 55, text: "MonkSynth", size: 24, color: "rgb(230 230 230)", bold: true },
  { top: 90, text: "TypeScript port for the web", size: 11, color: "rgb(140 140 140)" },
  { top: 135, text: "Created by Jonathan Taylor", size: 13, color: "rgb(190 190 190)" },
  { top: 171, text: "License", size: 13, color: "rgb(200 150 50)" },
  { top: 193, text: "MIT License © 2026 Jonathan Taylor", size: 13, color: "rgb(190 190 190)" },
  { top: 229, text: "Source Code", size: 13, color: "rgb(200 150 50)" },
  {
    top: 251,
    text: "github.com/JonET/monksynth",
    size: 13,
    color: "rgb(130 170 255)",
    href: "https://github.com/JonET/monksynth",
  },
  {
    top: 283,
    text: "A vocal synthesizer inspired by Delay Lama.",
    size: 13,
    color: "rgb(150 150 155)",
  },
  { top: 302, text: "Open source and free forever.", size: 13, color: "rgb(150 150 155)" },
  { top: 363, text: "Delay Lama", size: 14, color: "rgb(200 150 50)", bold: true },
  {
    top: 385,
    text: "The original plugin by AudioNerdz, 2002.",
    size: 13,
    color: "rgb(190 190 190)",
  },
  { top: 403, text: "The classic look is theirs.", size: 13, color: "rgb(150 150 155)" },
  {
    top: 423,
    text: "audionerdz.nl",
    size: 13,
    color: "rgb(130 170 255)",
    href: "http://www.audionerdz.nl/",
  },
]

export function InfoOverlay({ onClose }: Readonly<{ onClose: () => void }>) {
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="About MonkSynth"
      data-testid="lama-info"
      className="absolute inset-0 bg-[rgb(30_30_35)] font-sans"
      style={{ imageRendering: "auto" }}
    >
      <span className="absolute top-10 left-[30px] h-0.5 w-[300px] bg-[rgb(200_150_50)]" />
      <span className="absolute top-[355px] left-[30px] h-px w-[300px] bg-[rgb(200_150_50/0.47)]" />
      {LINES.map((l) => {
        const style = {
          top: `${l.top}px`,
          fontSize: `${l.size}px`,
          lineHeight: `${l.size >= 24 ? 30 : 18}px`,
          color: l.color,
        }
        const cls = `absolute right-5 left-5 text-center ${l.bold ? "font-bold" : ""}`
        return l.href ? (
          <a
            key={l.text}
            href={l.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`${cls} underline underline-offset-2`}
            style={style}
          >
            {l.text}
          </a>
        ) : (
          <p key={l.text} className={cls} style={style}>
            {l.text}
          </p>
        )
      })}
      <button
        ref={close}
        type="button"
        onClick={onClose}
        className="absolute top-[450px] left-[120px] h-9 w-[120px] cursor-pointer rounded-md bg-[rgb(200_150_50)] font-bold text-[14px] text-[rgb(30_30_35)] outline-none focus-visible:shadow-[0_0_0_2px_var(--color-gc-blue)]"
      >
        Close
      </button>
    </div>
  )
}
