"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import styles from "./BugcatWalker.module.css"

/*
 * Bugcat lives on the page's hairlines. Left alone he paces the line he is on, sits, blinks,
 * dozes off and now and then dances. He can be picked up and dropped: he falls until his
 * feet meet a line (the bottom edge of any box of a sheet) and carries on from there.
 */

type Sprite = "walk" | "sit" | "snooze" | "dance" | "spin"
/* drawn sizes in px; every sticker's feet are on its bottom edge */
const SPRITES: Record<Sprite, { src: string; w: number; h: number }> = {
  walk: { src: "/images/bugcat-walk.gif", w: 54, h: 40 },
  sit: { src: "/images/bugcat-sit.gif", w: 40, h: 46 },
  snooze: { src: "/images/bugcat-snooze.gif", w: 46, h: 36 },
  dance: { src: "/images/bugcat-dance.gif", w: 61, h: 46 },
  spin: { src: "/images/bugcat-loaf-spin.gif", w: 55, h: 34 },
}

type Mode = Sprite | "held" | "fall" | "land"
const SPRITE_FOR: Record<Mode, Sprite> = {
  walk: "walk",
  sit: "sit",
  snooze: "snooze",
  dance: "dance",
  spin: "spin",
  held: "sit",
  fall: "sit",
  land: "sit",
}

const WALK_SPEED = 30 // px a second
const GRAVITY = 2600 // px a second, each second
const MAX_FALL = 1800
const MAX_THROW = 900
const HOME_FROM = 0.42 // on his own strip he keeps clear of the title
const EDGE = 8 // how close to a line's end he goes
const DIZZY_AFTER = 320 // a fall longer than this leaves him spinning
const WIDE = "(min-width: 1024px)"
const STILL = "(prefers-reduced-motion: reduce)"

type Line = { el: HTMLElement | null; left: number; right: number; y: number }

const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export function BugcatWalker() {
  const anchor = useRef<HTMLSpanElement>(null)
  const cat = useRef<HTMLDivElement>(null)
  const sprite = useRef<HTMLImageElement>(null)
  // He is drawn only on wide screens, as before; known in the browser alone.
  const [wide, setWide] = useState(false)

  useEffect(() => {
    const query = window.matchMedia(WIDE)
    const sync = () => setWide(query.matches)
    sync()
    query.addEventListener("change", sync)
    return () => query.removeEventListener("change", sync)
  }, [])

  useEffect(() => {
    const body = cat.current
    const img = sprite.current
    const mark = anchor.current
    if (!wide || !body || !img || !mark) return

    // The box of the sheet a node sits in: its bottom edge is a line he can stand on.
    const sheet = mark.closest("[data-catwalk]")
    let home = mark as HTMLElement
    while (home.parentElement && home.parentElement !== sheet) home = home.parentElement
    if (!sheet) return

    const measure = (el: HTMLElement | null): Line => {
      if (!el) {
        // no line under him: the bottom of the page is the floor
        const root = document.documentElement
        return { el, left: 0, right: root.clientWidth, y: root.scrollHeight }
      }
      const r = el.getBoundingClientRect()
      const left = r.left + window.scrollX + (el === home ? r.width * HOME_FROM : 0)
      return { el, left, right: r.right + window.scrollX, y: r.bottom + window.scrollY }
    }
    const allLines = (): Line[] =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-catwalk] > *"))
        .filter((el) => el.offsetParent !== null)
        .map(measure)
        .filter((line) => line.right - line.left >= 60)

    let mode: Mode = "walk"
    let shown: Sprite | null = null
    let line: HTMLElement | null = home
    let cx = measure(home).left + EDGE + SPRITES.walk.w / 2
    let y = measure(home).y
    let dir = 1
    let vx = 0
    let vy = 0
    let tilt = 0
    let until = 0
    let fellFrom = 0
    let lines: Line[] = []
    let linesAt = 0

    const enter = (next: Mode, ms: number) => {
      mode = next
      until = performance.now() + ms
      body.dataset.mode = next
      const name = SPRITE_FOR[next]
      if (name !== shown) {
        shown = name
        img.src = SPRITES[name].src
        img.width = SPRITES[name].w
        img.height = SPRITES[name].h
      }
    }

    // What he does next when left alone.
    const idle = () => {
      const roll = Math.random()
      if (mode === "sit") {
        if (roll < 0.25) return enter("snooze", between(8000, 14000))
        if (roll < 0.4) return enter("dance", 2000)
        dir = Math.random() < 0.5 ? -1 : 1
        return enter("walk", between(5000, 12000))
      }
      enter("sit", between(3000, 6000))
    }

    const draw = () => {
      const { w, h } = SPRITES[SPRITE_FOR[mode]]
      body.style.transform = `translate3d(${cx - w / 2}px, ${y - h - 1}px, 0)`
      body.style.setProperty("--flip", mode === "walk" && dir > 0 ? "-1" : "1")
      body.style.setProperty("--tilt", `${tilt.toFixed(1)}deg`)
    }

    const fall = (dt: number, now: number) => {
      if (now - linesAt > 300) {
        lines = allLines()
        linesAt = now
      }
      vy = Math.min(MAX_FALL, vy + GRAVITY * dt)
      vx *= 1 - Math.min(1, 1.5 * dt)
      const half = SPRITES.sit.w / 2
      const width = document.documentElement.clientWidth
      cx += vx * dt
      if (cx < half || cx > width - half) {
        cx = clamp(cx, half, width - half)
        vx *= -0.4
      }
      const before = y
      y += vy * dt
      tilt = clamp(vx * 0.03, -25, 25)
      if (vy < 0) return

      // The first line his feet pass through, of those that are under him.
      const floor = measure(null)
      let hit: Line | null = y >= floor.y ? floor : null
      for (const candidate of lines) {
        const under = cx >= candidate.left - 4 && cx <= candidate.right + 4
        const crossed = before <= candidate.y + 0.5 && y >= candidate.y
        if (under && crossed && (!hit || candidate.y < hit.y)) hit = candidate
      }
      if (!hit) return
      line = hit.el
      y = hit.y
      vx = 0
      vy = 0
      tilt = 0
      enter("land", 240)
    }

    const stand = (dt: number, now: number) => {
      // Stay glued to the line through any reflow; if its box has gone, go home.
      let at = measure(line)
      if (line && at.right - at.left <= 0) {
        line = home
        at = measure(home)
      }
      y = at.y
      const half = SPRITES[SPRITE_FOR[mode]].w / 2
      const lo = at.left + EDGE + half
      const hi = at.right - EDGE - half
      if (mode === "walk") {
        if (hi - lo < 20) return enter("sit", between(3000, 6000))
        cx += dir * WALK_SPEED * dt
        if (cx >= hi) dir = -1
        if (cx <= lo) dir = 1
      }
      cx = hi > lo ? clamp(cx, lo, hi) : (at.left + at.right) / 2
      if (now < until) return
      if (mode === "land") {
        if (y - fellFrom > DIZZY_AFTER) return enter("spin", 1920)
        return enter("sit", between(1200, 2500))
      }
      idle()
    }

    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (mode === "fall") fall(dt, now)
      // in the hand he swings back to hanging straight once the hand stops
      else if (mode === "held") tilt *= 1 - Math.min(1, 6 * dt)
      else stand(dt, now)
      draw()
      frame = requestAnimationFrame(tick)
    }

    // Picking him up. A press that barely moves is a pat, not a carry.
    let grab = { dx: 0, dy: 0 }
    let pressed = { x: 0, y: 0, t: 0, line: null as HTMLElement | null, mode: "sit" as Mode }
    let trail: { x: number; y: number; t: number }[] = []

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      e.preventDefault()
      body.setPointerCapture(e.pointerId)
      grab = { dx: e.pageX - cx, dy: e.pageY - y }
      pressed = { x: e.pageX, y: e.pageY, t: e.timeStamp, line, mode }
      trail = [{ x: e.pageX, y: e.pageY, t: e.timeStamp }]
      enter("held", Number.POSITIVE_INFINITY)
    }
    const onMove = (e: PointerEvent) => {
      if (mode !== "held") return
      const prev = trail[trail.length - 1]
      cx = e.pageX - grab.dx
      y = e.pageY - grab.dy
      trail.push({ x: e.pageX, y: e.pageY, t: e.timeStamp })
      trail = trail.filter((p) => e.timeStamp - p.t <= 100)
      const swing = prev ? ((e.pageX - prev.x) / Math.max(1, e.timeStamp - prev.t)) * 40 : 0
      tilt = clamp(tilt * 0.8 + swing * 0.2, -30, 30)
    }
    const onUp = (e: PointerEvent) => {
      if (mode !== "held") return
      const moved = Math.hypot(e.pageX - pressed.x, e.pageY - pressed.y)
      if (moved < 6 && e.timeStamp - pressed.t < 400) {
        // a pat: he is put back where he was, woken if asleep, and dances
        line = pressed.line
        tilt = 0
        return enter(pressed.mode === "snooze" ? "sit" : "dance", 2000)
      }
      const from = trail[0]
      const span = Math.max(16, e.timeStamp - from.t) / 1000
      vx = clamp((e.pageX - from.x) / span, -MAX_THROW, MAX_THROW)
      vy = clamp((e.pageY - from.y) / span, -MAX_THROW, MAX_THROW)
      fellFrom = y
      line = null
      linesAt = 0
      enter("fall", Number.POSITIVE_INFINITY)
    }

    for (const { src } of Object.values(SPRITES)) new Image().src = src

    if (window.matchMedia(STILL).matches) {
      // No pacing and no carrying for readers who asked for stillness: he just sits there.
      enter("sit", Number.POSITIVE_INFINITY)
      const settle = () => {
        const at = measure(home)
        cx = at.left + EDGE + SPRITES.sit.w / 2
        y = at.y
        draw()
      }
      settle()
      window.addEventListener("resize", settle)
      return () => window.removeEventListener("resize", settle)
    }

    enter("walk", between(5000, 12000))
    body.addEventListener("pointerdown", onDown)
    body.addEventListener("pointermove", onMove)
    body.addEventListener("pointerup", onUp)
    body.addEventListener("pointercancel", onUp)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      body.removeEventListener("pointerdown", onDown)
      body.removeEventListener("pointermove", onMove)
      body.removeEventListener("pointerup", onUp)
      body.removeEventListener("pointercancel", onUp)
    }
  }, [wide])

  return (
    <>
      <span ref={anchor} className={styles.anchor} aria-hidden="true" />
      {wide
        ? createPortal(
            <div className={styles.layer} aria-hidden="true">
              <div ref={cat} className={styles.cat}>
                {/* biome-ignore lint/performance/noImgElement: animated gifs, which next/image would not optimise */}
                <img
                  ref={sprite}
                  src={SPRITES.walk.src}
                  width={SPRITES.walk.w}
                  height={SPRITES.walk.h}
                  alt=""
                  draggable={false}
                  className={styles.sprite}
                />
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
