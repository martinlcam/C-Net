"use client"

import { type ReactNode, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import styles from "./BugcatPet.module.css"
import { bugcatSound, hushBugcat, loadBugcatSounds, wakeBugcatSounds } from "./bugcat-sounds"

/*
 * Bugcat lives on the page's hairlines. Left alone he dances on the line he is on, wanders
 * along it, sits, blinks, looks about, eats and dozes off. How he is handled changes his mood. He can be picked up and dropped: he falls until his
 * feet meet a line and carries on from there. A line is the bottom edge of any box of a sheet
 * (`data-catwalk` on the grid) or of any element marked `data-catline`.
 */

type Sprite =
  | "walk"
  | "sit"
  | "doze"
  | "snooze"
  | "dance"
  | "eat"
  | "turn"
  | "spin"
  | "angry"
  | "sulk"
  | "shiver"
  | "glare"
  | "love"
/*
 * Sizes in px before scaling to the box he starts in; every sticker's feet are on its bottom
 * edge. `loop` is how long one run of the sticker takes, for the moods that play it through.
 */
const SPRITES: Record<Sprite, { src: string; w: number; h: number; loop: number }> = {
  walk: { src: "/images/bugcat-walk.gif", w: 54, h: 40, loop: 1920 },
  sit: { src: "/images/bugcat-sit.gif", w: 40, h: 46, loop: 2970 },
  // nodding off: played once, on the way from sitting to asleep
  doze: { src: "/images/bugcat-doze.gif", w: 55, h: 46, loop: 1600 },
  snooze: { src: "/images/bugcat-snooze.gif", w: 46, h: 36, loop: 1000 },
  dance: { src: "/images/bugcat-dance.gif", w: 61, h: 46, loop: 1000 },
  // a bowl of ramen, start to finish
  eat: { src: "/images/bugcat-eat.gif", w: 62, h: 56, loop: 12180 },
  // looking about: he turns on the spot
  turn: { src: "/images/bugcat-turn.gif", w: 51, h: 36, loop: 900 },
  // dizzy after a long fall
  spin: { src: "/images/bugcat-loaf-spin.gif", w: 55, h: 34, loop: 960 },
  // thrown hard: he huffs and turns his back
  angry: { src: "/images/bugcat-angry.gif", w: 50, h: 42, loop: 950 },
  // picked up once too often: arms folded, one eye on you
  sulk: { src: "/images/bugcat-sulk.gif", w: 45, h: 44, loop: 1700 },
  // carried about for a long time
  shiver: { src: "/images/bugcat-shiver.gif", w: 56, h: 38, loop: 1200 },
  // woken up
  glare: { src: "/images/bugcat-glare.gif", w: 43, h: 36, loop: 1840 },
  // patted twice, or patted out of a bad mood
  love: { src: "/images/bugcat-love.gif", w: 72, h: 54, loop: 3000 },
}

type Mode = Sprite | "held" | "fall" | "land"
/* in the hand and in the air he is drawn sitting */
const spriteFor = (mode: Mode): Sprite => (mode in SPRITES ? (mode as Sprite) : "sit")

const WALK_SPEED = 30 // px a second
const GRAVITY = 2600 // px a second, each second
const MAX_FALL = 1800
const MAX_THROW = 1400
const EDGE = 8 // how close to a line's end he goes
const DIZZY_AFTER = 320 // a fall longer than this leaves him spinning
// A flick is the whole point, so one hard throw is taken in good humour. He only lands cross
// when really hurled, twice within a short while.
const HARD_THROW = { speed: 1100, twiceWithin: 20_000 } // px a second; ms
const LONG_CARRY = 4000 // ms in the hand before it frightens him
const FED_UP = { pickups: 3, within: 30_000 } // this many pickups this quickly and he sulks
const PAT_AGAIN = 4000 // a second pat this soon after the first wins his heart
const STILL = "(prefers-reduced-motion: reduce)"

type Line = { el: HTMLElement | null; left: number; right: number; y: number }

const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

type Props = {
  /** Styles the invisible mark whose bottom edge is the line he starts on. */
  lineClassName: string
  /** Shown in his place until the page is live in the browser. */
  children: ReactNode
  /** A note beside his starting spot; it fades for good the first time he is picked up. */
  hint?: ReactNode
}

export function BugcatPet({ lineClassName, children, hint }: Readonly<Props>) {
  const anchor = useRef<HTMLSpanElement>(null)
  const cat = useRef<HTMLDivElement>(null)
  const sprite = useRef<HTMLImageElement>(null)
  // He is drawn over the whole page, which only exists in the browser.
  const [live, setLive] = useState(false)
  useEffect(() => setLive(true), [])
  const [carried, setCarried] = useState(false)

  useEffect(() => {
    const body = cat.current
    const img = sprite.current
    const home = anchor.current
    if (!live || !body || !img || !home) return

    // He is drawn to suit the box he starts in: a third of its height, 68px at most; where
    // the boxes stack and his mark fills the whole box, 60px.
    let scale = 1
    const rescale = () => {
      const box = home.parentElement?.getBoundingClientRect().height ?? 0
      const stacked = home.getBoundingClientRect().height >= box - 1
      scale = (stacked ? 60 : clamp(box * 0.34, 40, 68)) / SPRITES.dance.h
    }
    rescale()
    const size = (name: Sprite) => ({ w: SPRITES[name].w * scale, h: SPRITES[name].h * scale })

    const measure = (el: HTMLElement | null): Line => {
      if (!el) {
        // no line under him: the bottom of the page is the floor
        const root = document.documentElement
        return { el, left: 0, right: root.clientWidth, y: root.scrollHeight }
      }
      const r = el.getBoundingClientRect()
      return {
        el,
        left: r.left + window.scrollX,
        right: r.right + window.scrollX,
        y: r.bottom + window.scrollY,
      }
    }
    const allLines = (): Line[] =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-catwalk] > *, [data-catline]"))
        .filter((el) => el.offsetParent !== null)
        .map(measure)
        .filter((line) => line.right - line.left >= 60)

    const middle = (at: Line) => (at.left + at.right) / 2
    let mode: Mode = "dance"
    let shown: Sprite | null = null
    let line: HTMLElement | null = home
    let cx = middle(measure(home))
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
      // the purr belongs to the mood and ends with it
      if (mode === "love" && next !== "love") hushBugcat()
      mode = next
      until = performance.now() + ms
      body.dataset.mode = next
      const name = spriteFor(next)
      if (name !== shown) {
        shown = name
        img.src = SPRITES[name].src
        resize()
      }
    }
    const resize = () => {
      if (!shown) return
      img.style.width = `${size(shown).w}px`
      img.style.height = `${size(shown).h}px`
    }

    // What he does next when left alone. Dancing is what he likes best.
    const stroll = () => {
      dir = Math.random() < 0.5 ? -1 : 1
      enter("walk", between(4000, 9000))
    }
    const loops = (name: Sprite, times: number) => enter(name, SPRITES[name].loop * times)
    const idle = () => {
      const roll = Math.random()
      // nodding off always ends asleep
      if (mode === "doze") return enter("snooze", between(8000, 14000))
      if (mode === "sit") {
        if (roll < 0.12) return loops("doze", 1)
        if (roll < 0.5) return enter("dance", between(4000, 9000))
        if (roll < 0.62) return loops("eat", 1)
        if (roll < 0.74) return loops("turn", 3 + Math.floor(Math.random() * 3))
        return stroll()
      }
      if (mode === "dance" && roll < 0.4) return stroll()
      enter("sit", between(2000, 5000))
    }

    // How he takes being put down, decided as he is let go and shown once he has landed.
    let reaction: Sprite = "sit"
    let pickups: number[] = []
    let lastPat = 0
    let lastHurl = Number.NEGATIVE_INFINITY
    const react = () => {
      const mood = reaction
      reaction = "sit"
      if (mood !== "sit") bugcatSound(mood as "sulk" | "angry" | "shiver")
      if (mood === "sulk") return loops("sulk", 3)
      if (mood === "angry") return loops("angry", 3)
      if (mood === "shiver") return loops("shiver", 2)
      enter("sit", between(1200, 2500))
    }

    const draw = () => {
      const { w, h } = size(spriteFor(mode))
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
      const half = size("sit").w / 2
      const width = document.documentElement.clientWidth
      cx += vx * dt
      if (cx < half || cx > width - half) {
        cx = clamp(cx, half, width - half)
        bugcatSound("bounce", Math.abs(vx) / MAX_THROW)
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
      bugcatSound("land", (y - fellFrom) / (DIZZY_AFTER * 2))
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
      const half = size(spriteFor(mode)).w / 2
      const lo = at.left + EDGE + half
      const hi = at.right - EDGE - half
      if (mode === "walk") {
        if (hi - lo < 20) return enter("sit", between(3000, 6000))
        cx += dir * WALK_SPEED * dt
        if (cx >= hi) dir = -1
        if (cx <= lo) dir = 1
      }
      cx = hi > lo ? clamp(cx, lo, hi) : middle(at)
      if (now < until) return
      if (mode === "land") {
        if (y - fellFrom > DIZZY_AFTER) return loops("spin", 2)
        return react()
      }
      // the dizziness passes first, then he tells you what he thought of it
      if (mode === "spin") return react()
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
    let pressed = {
      x: 0,
      y: 0,
      t: 0,
      line: null as HTMLElement | null,
      mode: "sit" as Mode,
      lifted: false,
    }
    let trail: { x: number; y: number; t: number }[] = []

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      e.preventDefault()
      wakeBugcatSounds()
      setCarried(true)
      try {
        // keeps the drag his even when the pointer outruns him
        body.setPointerCapture(e.pointerId)
      } catch {
        // a pointer the browser has already let go of: he can still be dragged while under it
      }
      grab = { dx: e.pageX - cx, dy: e.pageY - y }
      const now = performance.now()
      pressed = { x: e.pageX, y: e.pageY, t: now, line, mode, lifted: false }
      trail = [{ x: e.pageX, y: e.pageY, t: now }]
      enter("held", Number.POSITIVE_INFINITY)
    }
    const onMove = (e: PointerEvent) => {
      if (mode !== "held") return
      const now = performance.now()
      const prev = trail[trail.length - 1]
      cx = e.pageX - grab.dx
      y = e.pageY - grab.dy
      trail.push({ x: e.pageX, y: e.pageY, t: now })
      trail = trail.filter((p) => now - p.t <= 100)
      // he mews once it is plainly a carry and not a pat
      if (!pressed.lifted && Math.hypot(e.pageX - pressed.x, e.pageY - pressed.y) >= 6) {
        pressed.lifted = true
        bugcatSound("pickup")
      }
      const swing = prev ? ((e.pageX - prev.x) / Math.max(1, now - prev.t)) * 40 : 0
      tilt = clamp(tilt * 0.8 + swing * 0.2, -30, 30)
    }
    const onUp = (e: PointerEvent) => {
      if (mode !== "held") return
      wakeBugcatSounds()
      const now = performance.now()
      const moved = Math.hypot(e.pageX - pressed.x, e.pageY - pressed.y)
      if (moved < 6 && now - pressed.t < 400) {
        // A pat: he is put back where he was. Woken, he glares; patted out of a bad mood,
        // or patted twice running, he is won over; otherwise he dances.
        line = pressed.line
        tilt = 0
        const again = now - lastPat < PAT_AGAIN
        lastPat = now
        const woken = pressed.mode === "snooze" || pressed.mode === "doze"
        const cross = pressed.mode === "sulk" || pressed.mode === "angry"
        const won = !woken && (cross || again)
        if (woken) bugcatSound("glare")
        else bugcatSound(won ? "love" : "pat")
        if (woken) return loops("glare", 2)
        return won ? loops("love", 1) : loops("dance", 2)
      }
      pickups = [...pickups.filter((t) => now - t < FED_UP.within), now]
      // Thrown with the speed of the hand over its last tenth of a second; a hand that had
      // already stopped just lets go.
      const from = trail.find((p) => now - p.t <= 100)
      const span = from ? Math.max(16, now - from.t) / 1000 : 1
      vx = from ? clamp((e.pageX - from.x) / span, -MAX_THROW, MAX_THROW) : 0
      vy = from ? clamp((e.pageY - from.y) / span, -MAX_THROW, MAX_THROW) : 0
      if (pickups.length >= FED_UP.pickups) {
        reaction = "sulk"
        pickups = []
      } else if (Math.hypot(vx, vy) > HARD_THROW.speed) {
        reaction = now - lastHurl < HARD_THROW.twiceWithin ? "angry" : "sit"
        lastHurl = reaction === "angry" ? Number.NEGATIVE_INFINITY : now
      } else if (now - pressed.t > LONG_CARRY) reaction = "shiver"
      else reaction = "sit"
      fellFrom = y
      line = null
      linesAt = 0
      enter("fall", Number.POSITIVE_INFINITY)
    }

    // Fetch the stickers ahead of their first use so no mood starts on a blank; the ramen
    // one is large, so it waits until the page has been open a few seconds.
    for (const [name, { src }] of Object.entries(SPRITES)) {
      if (name !== "eat") new Image().src = src
    }
    const ramen = window.setTimeout(() => {
      new Image().src = SPRITES.eat.src
      loadBugcatSounds()
    }, 5000)

    if (window.matchMedia(STILL).matches) {
      // No pacing and no carrying for readers who asked for stillness: he just sits there.
      enter("sit", Number.POSITIVE_INFINITY)
      const settle = () => {
        rescale()
        resize()
        const at = measure(home)
        cx = middle(at)
        y = at.y
        draw()
      }
      settle()
      window.addEventListener("resize", settle)
      return () => {
        window.clearTimeout(ramen)
        window.removeEventListener("resize", settle)
      }
    }

    const refit = () => {
      rescale()
      resize()
    }
    enter("dance", between(6000, 10000))
    window.addEventListener("resize", refit)
    body.addEventListener("pointerdown", onDown)
    body.addEventListener("pointermove", onMove)
    body.addEventListener("pointerup", onUp)
    body.addEventListener("pointercancel", onUp)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      hushBugcat()
      window.clearTimeout(ramen)
      window.removeEventListener("resize", refit)
      body.removeEventListener("pointerdown", onDown)
      body.removeEventListener("pointermove", onMove)
      body.removeEventListener("pointerup", onUp)
      body.removeEventListener("pointercancel", onUp)
    }
  }, [live])

  return (
    <>
      <span ref={anchor} data-catline="start" className={lineClassName} aria-hidden="true" />
      {hint ? (
        <span className={styles.hint} data-gone={carried || undefined}>
          {hint}
        </span>
      ) : null}
      {live
        ? createPortal(
            <div className={styles.layer} aria-hidden="true">
              <div ref={cat} className={styles.cat}>
                {/* biome-ignore lint/performance/noImgElement: animated gifs, which next/image would not optimise */}
                <img
                  ref={sprite}
                  src={SPRITES.dance.src}
                  alt=""
                  draggable={false}
                  className={styles.sprite}
                />
              </div>
            </div>,
            document.body
          )
        : children}
    </>
  )
}
