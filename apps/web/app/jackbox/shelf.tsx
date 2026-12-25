"use client"

import type { JackboxPack } from "@cnet/core/jackbox/packs"
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "framer-motion"
import {
  CircleAlert,
  Crown,
  EyeOff,
  LogIn,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Square,
  TriangleAlert,
  UserCheck,
  Users,
  UserX,
  Volume2,
} from "lucide-react"
import { type SyntheticEvent, useCallback, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { SNAP } from "@/app/cnet/dashboard/_components/dash-page"
import { Spinner } from "@/components/Spinner"
import {
  exchangeSeat,
  isRateLimited,
  JackboxApiError,
  type JackboxStatus,
  jackboxApi,
  type ShelfState,
} from "@/lib/jackbox-api"
import { SITE_URL } from "@/lib/site"
import { Button, type ButtonProps } from "@/stories/button/button"
import { Bookcase, SLOT_ATTR } from "./bookcase"
import { boxLook } from "./bookcase-layout"
import { CART_LABEL, coverOf } from "./cart-cover"
import { ConsoleScene, ReturnFlight } from "./console"
import type { ConsolePhase } from "./console-phase"
import { preloadCover } from "./cover-load"
import { autoFullscreenWanted, enterFullscreen, isFullscreenKey } from "./fullscreen"
import { hostName } from "./host"
import { pickPack } from "./pick"
import { type FlightNotes, useConsole } from "./use-console"
import { type ConsoleSound, useConsoleSound } from "./use-console-sound"

type Props = {
  catalogue: JackboxPack[]
  streamUrl: string
  /** Where a seat ticket is spent for the stream host's seat cookie (the edge's /_jbx/seat). */
  seatUrl: string
  superuser: boolean
  /** The display name of whoever is signed in here: the host, for a game they start. */
  you: string
}

const POLL_MS = 3_000
const SOUND_HINT_MS = 5_000

/* Said by the corner light's tooltip and to screen readers; never printed on the page. */
const STATE_LABEL: Record<ShelfState, string> = {
  idle: "Ready",
  starting: "Loading",
  running: "Live",
  stopping: "Ejecting",
  resetting: "Resetting",
  error: "Problem",
  offline: "Offline",
}

/* The shelf session ended: get a new one from the main site, signing in there if need be. */
const SIGN_IN = `${SITE_URL}/jackbox/go`

/** Take or keep the seat, then spend its ticket at the stream host. False: no seat cookie. */
async function takeSeat(seatUrl: string): Promise<boolean> {
  const { ticket } = await jackboxApi.join()
  return exchangeSeat(seatUrl, ticket)
}

/*
 * The cover of the box under the pointer, the finger or the focus is asked for then, so it is
 * here before the click's flight has turned the box into a cartridge. No other is fetched: a
 * phone gets the one it touched, not all eleven.
 */
function warmCover(event: SyntheticEvent<HTMLElement>): void {
  if (CART_LABEL !== "cover") return
  const id = (event.target as Element).closest(`[${SLOT_ATTR}]`)?.getAttribute(SLOT_ATTR)
  if (id) preloadCover(coverOf(id).art)
}

function packTitle(catalogue: JackboxPack[], id: string | null): string {
  return catalogue.find((p) => p.id === id)?.title ?? "the pack"
}

export function Shelf({ catalogue, streamUrl, seatUrl, superuser, you }: Readonly<Props>) {
  const [status, setStatus] = useState<JackboxStatus | null>(null)
  const [reconnecting, setReconnecting] = useState(false)
  const [signedOut, setSignedOut] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [joined, setJoined] = useState(false)
  const [full, setFull] = useState(false)
  const [pick, setPick] = useState<string | null>(null)
  const joinedAt = useRef(0)
  const screen = useRef<HTMLDivElement>(null)

  const refresh = useCallback(async () => {
    const askedAt = Date.now()
    try {
      const next = await jackboxApi.status()
      setStatus(next)
      setReconnecting(false)
      // A poll sent before the last join answered may not know about the seat yet.
      if (!next.seated && askedAt > joinedAt.current) setJoined(false)
    } catch (error) {
      if (error instanceof JackboxApiError && (error.status === 401 || error.status === 403)) {
        setSignedOut(true)
        setJoined(false)
      } else {
        setReconnecting(true)
      }
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = setInterval(() => void refresh(), POLL_MS)
    return () => clearInterval(timer)
  }, [refresh])

  const act = useCallback(
    async (label: string, run: () => Promise<unknown>) => {
      setBusy(label)
      setProblem(null)
      try {
        await run()
      } catch (error) {
        // A rate limit is not worth a warning: the next poll shows where things stand.
        if (!isRateLimited(error))
          setProblem(error instanceof Error ? error.message : "That did not work.")
      } finally {
        setBusy(null)
        await refresh()
      }
    },
    [refresh]
  )

  const join = useCallback(async () => {
    setProblem(null)
    setFull(false)
    try {
      // The frame is shown only once the stream host has the seat cookie, so it never loads
      // without one and shows a sign-in error instead of the game.
      if (!(await takeSeat(seatUrl))) {
        setProblem("Could not reach the stream.")
        return
      }
      joinedAt.current = Date.now()
      setJoined(true)
    } catch (error) {
      if (error instanceof JackboxApiError && error.message === "full") setFull(true)
      else if (!isRateLimited(error))
        setProblem(error instanceof Error ? error.message : "Could not take a seat.")
    }
  }, [seatUrl])

  const leave = useCallback(() => {
    setJoined(false)
    jackboxApi.leave()
  }, [])

  // The drawn console: which box is in it or on its way, and whether the stage is up. The pick
  // is what puts the stage on the page in the click, before the machine has said anything.
  const deck = useConsole(status, pick, problem)
  const { holdForScreen } = deck
  // Here, not in the stage: the stage is not on the page yet for the click that picks a box,
  // and that click is what lets the box be heard going in. Silent once the game's own sound is up.
  const sound = useConsoleSound(
    deck.phase,
    joined && deck.status?.seated === true && deck.status.state === "running"
  )

  /*
   * A pick shows the screen, starting, in the click itself, and takes it full screen there once:
   * a later status, a reload or someone else's game never does. The start call is not held up.
   */
  const start = useCallback(
    (pack: JackboxPack) => {
      const goFull = autoFullscreenWanted()
      void pickPack({
        show: () =>
          flushSync(() => {
            setPick(pack.id)
            // The box waits for the screen to be full before it flies in (use-console.ts).
            if (goFull) holdForScreen()
          }),
        goFull: () => {
          if (goFull) enterFullscreen(screen.current)
        },
        // At once, not after the box is in: the slow insert runs over the machine's loading.
        send: () => act(`start:${pack.id}`, () => jackboxApi.start(pack.id)),
        done: () => setPick(null),
      })
    },
    [act, holdForScreen]
  )

  useSeat(seatUrl, joined, setJoined, setFull, setProblem)

  if (signedOut) {
    return (
      <Frame indicator={null}>
        <div className="flex justify-center py-10">
          <Button asChild size="icon" className="size-14">
            <a
              href={SIGN_IN}
              aria-label="Your sign-in has ended. Sign in again"
              title="Sign in again"
            >
              <LogIn className="size-6" aria-hidden="true" />
            </a>
          </Button>
        </div>
      </Frame>
    )
  }

  const installed = status ? new Set(status.packs) : null
  const loaded = deck.pack
  const loadedPack = catalogue.find((p) => p.id === loaded) ?? null

  return (
    <Frame indicator={<Indicator status={status} reconnecting={reconnecting} problem={problem} />}>
      {deck.status && (
        <Stage
          screen={screen}
          status={deck.status}
          phase={deck.phase}
          held={deck.held}
          notes={deck.notes}
          sound={sound}
          title={packTitle(catalogue, loaded)}
          host={hostName(deck.status, pick !== null, you)}
          pack={loadedPack}
          streamUrl={streamUrl}
          joined={joined && deck.status.seated}
          full={full}
          busy={busy}
          onJoin={join}
          onLeave={leave}
          onStop={() => act("stop", jackboxApi.stop)}
          onRestart={() => act("restart", jackboxApi.restart)}
          moderation={
            superuser && deck.status.canModerate ? (
              <Moderation status={deck.status} busy={busy} act={act} />
            ) : null
          }
        />
      )}
      {deck.phase === "returning" && loadedPack && (
        <ReturnFlight
          packId={loadedPack.id}
          look={boxLook(loadedPack)}
          notes={deck.notes}
          shelf={deck.shelfRef}
        />
      )}

      <section
        aria-label="The shelf"
        ref={deck.shelfRef}
        onClickCapture={deck.notePick}
        onPointerOverCapture={warmCover}
        onFocusCapture={warmCover}
      >
        <Bookcase
          packs={catalogue}
          installed={installed}
          loaded={loaded}
          airborne={deck.phase === "flying" || deck.phase === "returning" ? loaded : null}
          disabled={!status?.canStart || busy !== null || deck.phase !== "shelf"}
          busy={busy}
          onStart={start}
        />
      </section>
    </Frame>
  )
}

/*
 * Keep the seat: refresh it every 20 s while the page is visible, and renew the stream host's
 * seat cookie (it lives 3 min) with each refresh's ticket; give the seat back on pagehide. A
 * failed renewal is tried again on the next tick, well inside the cookie's life.
 */
function useSeat(
  seatUrl: string,
  joined: boolean,
  setJoined: (v: boolean) => void,
  setFull: (v: boolean) => void,
  setProblem: (v: string | null) => void
) {
  useEffect(() => {
    if (!joined) return
    let stopped = false
    const keep = () => {
      if (stopped || document.visibilityState !== "visible") return
      takeSeat(seatUrl).catch((error: unknown) => {
        // 409: the seat is gone or full; 403: kicked from this game. A 429 just waits.
        if (error instanceof JackboxApiError && error.status === 409) {
          setJoined(false)
          if (error.message === "full") setFull(true)
        } else if (error instanceof JackboxApiError && error.status === 403) {
          setJoined(false)
          setProblem(error.message)
        }
      })
    }
    const timer = setInterval(keep, 20_000)
    const onVisible = () => keep()
    const onHide = () => jackboxApi.leave()
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("pagehide", onHide)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("pagehide", onHide)
    }
  }, [seatUrl, joined, setJoined, setFull, setProblem])
}

/** A square button that shows only its icon; its name is in aria-label and the tooltip. */
function IconButton({ label, ...props }: Readonly<ButtonProps & { label: string }>) {
  return <Button size="icon" aria-label={label} title={label} {...props} />
}

function Frame({
  indicator,
  children,
}: Readonly<{ indicator: React.ReactNode; children: React.ReactNode }>) {
  const reduce = useReducedMotion()
  return (
    <main className="relative mx-auto flex w-full max-w-6xl flex-col px-5 pt-10 pb-16 sm:px-8">
      <h1 className="sr-only">Jackbox</h1>
      {indicator}
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: SNAP }}
      >
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
      </motion.div>
    </main>
  )
}

/*
 * What the header pill and the shelf's line used to say, as a light in the corner: a spinner
 * while the machine has not answered, a grey light when it is offline or the page lost it, and
 * an alert icon when an action failed. Its words are in the tooltip and for screen readers.
 * It is empty while the shelf is ready or a game is in, where the machine's own light shows.
 */
function Indicator({
  status,
  reconnecting,
  problem,
}: Readonly<{ status: JackboxStatus | null; reconnecting: boolean; problem: string | null }>) {
  let mark: React.ReactNode = null
  let label = ""
  if (problem) {
    label = problem
    mark = <CircleAlert className="size-4 text-accent-red-60" aria-hidden="true" />
  } else if (status === null) {
    label = "Checking the machine"
    mark = <Spinner size={14} className="text-gc-faint" />
  } else if (reconnecting) {
    label = "Reconnecting"
    mark = <span className="size-2 animate-pulse rounded-full bg-gc-faint" aria-hidden="true" />
  } else if (status.state === "offline") {
    label = "The game machine is offline"
    mark = <span className="size-2 rounded-full bg-gc-faint" aria-hidden="true" />
  }
  return (
    <div
      role={problem ? "alert" : "status"}
      title={label || undefined}
      className="absolute top-3 right-5 flex size-6 items-center justify-center sm:right-8"
    >
      {mark}
      {label && <span className="sr-only">{label}</span>}
    </div>
  )
}

function Stage({
  screen,
  status,
  phase,
  held,
  notes,
  sound,
  title,
  host,
  pack,
  streamUrl,
  joined,
  full,
  busy,
  onJoin,
  onLeave,
  onStop,
  onRestart,
  moderation,
}: Readonly<{
  screen: React.RefObject<HTMLDivElement | null>
  status: JackboxStatus
  phase: ConsolePhase
  /** The phase has not started its clock yet: the screen is still changing size. */
  held: boolean
  notes: FlightNotes
  /** The console's own clicks and signals (use-console-sound.ts). */
  sound: ConsoleSound
  title: string
  /** Who started the game, by display name; said under the screen, so not in full screen. */
  host: string | null
  pack: JackboxPack | null
  streamUrl: string
  joined: boolean
  full: boolean
  busy: string | null
  onJoin: () => void
  onLeave: () => void
  onStop: () => void
  onRestart: () => void
  moderation: React.ReactNode
}>) {
  const wrap = screen
  const [pseudoFull, setPseudoFull] = useState(false)
  const [realFull, setRealFull] = useState(false)
  const [hint, setHint] = useState(false)
  const { state } = status
  const live = state === "running"

  useEffect(() => {
    if (!joined) return
    setHint(true)
    const t = setTimeout(() => setHint(false), SOUND_HINT_MS)
    return () => clearTimeout(t)
  }, [joined])

  useEffect(() => {
    const onChange = () => setRealFull(document.fullscreenElement === wrap.current)
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [wrap])

  // The viewport-filling stand-in ends with the picture, and before the box goes home.
  useEffect(() => {
    if (!joined || phase === "leaving") setPseudoFull(false)
  }, [joined, phase])

  const toggleFullscreen = () => {
    if (realFull) {
      void document.exitFullscreen()
      return
    }
    if (pseudoFull) {
      setPseudoFull(false)
      return
    }
    const el = wrap.current
    // iPhone Safari has no element fullscreen: fill the viewport instead.
    if (el?.requestFullscreen && document.fullscreenEnabled) {
      el.requestFullscreen().catch(() => setPseudoFull(true))
    } else {
      setPseudoFull(true)
    }
  }

  const look = pack ? boxLook(pack) : null
  const fullScreen = realFull || pseudoFull
  const pressed = (then: () => void) => () => {
    sound.press()
    then()
  }
  const prompt = stagePrompt({
    state,
    error: status.error,
    full,
    cap: status.cap,
    onJoin: pressed(onJoin),
  })

  // F does what the button does; before the picture is up it can only take real full screen,
  // since the viewport-filling stand-in has its leave button only over the picture.
  const onF = useRef(() => {})
  onF.current = () => {
    if (fullScreen || (joined && live)) toggleFullscreen()
    else enterFullscreen(wrap.current)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isFullscreenKey(e)) return
      e.preventDefault()
      onF.current()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  return (
    <section
      aria-label="Now playing"
      className={`pb-10 transition-opacity duration-150 ease-[var(--ease-snap)] ${phase === "leaving" && !held ? "opacity-0" : ""}`}
    >
      <div className="rounded-lg bg-[#1c1c1d] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_18px_36px_-24px_rgba(0,0,0,0.7)] sm:p-3">
        <div
          ref={wrap}
          className={
            pseudoFull
              ? "fixed inset-0 z-50 h-dvh w-dvw bg-black"
              : `relative w-full overflow-hidden rounded-md bg-[#0c0c0d] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05),inset_0_0_80px_rgba(0,0,0,0.9)] ${
                  // The console's picture is nearly square: on a phone the stage is too while it
                  // shows, so the machine is not a third of the width. The stream is 16:9.
                  joined && live ? "aspect-video" : "aspect-square sm:aspect-video"
                }`
          }
        >
          {joined && live ? (
            <>
              <iframe
                title={`${title}, live`}
                src={streamUrl}
                sandbox="allow-scripts allow-same-origin allow-pointer-lock"
                allow="autoplay"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full border-0"
              />
              <AnimatePresence>
                {hint && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.3, ease: SNAP }}
                    className="pointer-events-none absolute inset-x-0 top-4 flex justify-center"
                  >
                    <output className="inline-flex size-10 items-center justify-center rounded-lg bg-black/70 text-white">
                      <Volume2 className="size-5" aria-hidden="true" />
                      <span className="sr-only">No sound? Tap the picture.</span>
                    </output>
                  </motion.div>
                )}
              </AnimatePresence>
              {pseudoFull && (
                <button
                  type="button"
                  onClick={() => setPseudoFull(false)}
                  className="absolute top-3 right-3 inline-flex size-10 items-center justify-center rounded-lg bg-black/60 text-white outline-none focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]"
                  aria-label="Leave full screen"
                  title="Leave full screen"
                >
                  <Minimize2 className="size-4" aria-hidden="true" />
                </button>
              )}
            </>
          ) : null}
          <ConsoleScene
            show={!(joined && live)}
            phase={phase}
            held={held}
            packId={pack?.id ?? null}
            look={look}
            notes={notes}
            aside={prompt.aside}
            play={prompt.play}
            onEject={status.canStop ? pressed(onStop) : undefined}
            ejectDisabled={busy !== null}
            sound={{ muted: sound.muted, onToggle: sound.toggleMuted }}
          >
            <output className="sr-only">
              {title}: {STATE_LABEL[state]}
            </output>
          </ConsoleScene>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {host && <Host name={host} />}
          {moderation}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {joined && live && (
            <>
              <IconButton
                label={fullScreen ? "Leave full screen" : "Full screen"}
                variant="secondary"
                onClick={toggleFullscreen}
              >
                {fullScreen ? (
                  <Minimize2 className="size-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="size-4" aria-hidden="true" />
                )}
              </IconButton>
              <IconButton label="Stop watching" variant="ghost" onClick={onLeave}>
                <EyeOff className="size-4" aria-hidden="true" />
              </IconButton>
            </>
          )}
          {status.canStop && state === "error" && (
            <IconButton
              label="Restart"
              variant="secondary"
              onClick={onRestart}
              disabled={busy !== null}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
            </IconButton>
          )}
          {status.canStop && (
            <IconButton
              label="Eject"
              variant="destructive"
              onClick={onStop}
              disabled={busy !== null}
            >
              <Square className="size-3.5" aria-hidden="true" />
            </IconButton>
          )}
        </div>
      </div>
    </section>
  )
}

/*
 * Who started the game on the stage. It stands under the screen, outside the element that goes
 * full screen, so it is on the page and never over the picture.
 */
function Host({ name }: Readonly<{ name: string }>) {
  return (
    <p className="flex h-11 min-w-0 max-w-full items-center gap-2 rounded-lg bg-gc-surface px-3.5 text-base text-gc-ink">
      <Crown className="size-5 shrink-0" aria-hidden="true" />
      <span className="shrink-0 text-gc-muted">Host:</span>
      <span className="truncate font-bold" title={name}>
        {name}
      </span>
    </p>
  )
}

/* Sized by the console's picture (console.module.css): a thumb's width on a phone, up from there. */
const PRESS_ICON = "size-[42%]"

type Play = { label: string; onPress: () => void }

/*
 * What the screen offers while the stream is not up. The thing to press is the green play key on
 * the console's deck: it joins the game, with its sound, or tries again when the seats were all
 * taken. What there is to know (the seats are all taken, the machine hit a problem) stands in
 * the picture's top left corner, on the stage's light ground.
 */
function stagePrompt({
  state,
  error,
  full,
  cap,
  onJoin,
}: Readonly<{
  state: ShelfState
  error: string | null
  full: boolean
  cap: number
  onJoin: () => void
}>): { aside: React.ReactNode; play: Play | undefined } {
  if (state === "error") {
    const said = error ? `The machine hit a problem: ${error}` : "The machine hit a problem"
    return {
      aside: (
        <span title={said} className="inline-flex text-[#9e393e]">
          <TriangleAlert className="size-[calc(var(--press)*0.5)]" aria-hidden="true" />
          <span className="sr-only">{said}</span>
        </span>
      ),
      play: undefined,
    }
  }
  if (state !== "running") return { aside: null, play: undefined }
  if (full) {
    return {
      aside: (
        <span
          className="inline-flex size-[var(--press)] items-center justify-center rounded-lg bg-[#1d1b2a] text-[#f6efe2]"
          title={`All ${cap} seats are taken`}
        >
          <Users className={PRESS_ICON} aria-hidden="true" />
          <span className="sr-only">All {cap} seats are taken.</span>
        </span>
      ),
      play: { label: "Try again", onPress: onJoin },
    }
  }
  return { aside: null, play: { label: "Join (with sound)", onPress: onJoin } }
}

/*
 * The superuser's seat controls, beside the machine: one drop button per seat, one let-back-in
 * button per email kicked from this game, then recheck.
 */
function Moderation({
  status,
  busy,
  act,
}: Readonly<{
  status: JackboxStatus
  busy: string | null
  act: (label: string, run: () => Promise<unknown>) => Promise<void>
}>) {
  const holders = status.seatHolders ?? []
  const kicked = status.kicked ?? []
  return (
    <ul aria-label="Seats" className="flex flex-wrap items-center gap-2">
      {holders.map((email) => (
        <li key={email}>
          <IconButton
            label={`Drop seat: ${email}`}
            variant="outline"
            disabled={busy !== null}
            onClick={() => act(`kick:${email}`, () => jackboxApi.kick(email))}
          >
            <UserX className="size-4" aria-hidden="true" />
          </IconButton>
        </li>
      ))}
      {kicked.map((email) => (
        <li key={`kicked:${email}`}>
          <IconButton
            label={`Let back in: ${email}`}
            variant="ghost"
            disabled={busy !== null}
            onClick={() => act(`unkick:${email}`, () => jackboxApi.unkick(email))}
          >
            <UserCheck className="size-4" aria-hidden="true" />
          </IconButton>
        </li>
      ))}
      <li>
        <IconButton
          label="Recheck everyone"
          variant="outline"
          disabled={busy !== null}
          onClick={() => act("recheck", jackboxApi.recheck)}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
        </IconButton>
      </li>
    </ul>
  )
}
