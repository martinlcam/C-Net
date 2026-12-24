"use client"

import type { JackboxPack } from "@cnet/core/jackbox/packs"
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "framer-motion"
import {
  CircleAlert,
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
import { useCallback, useEffect, useRef, useState } from "react"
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
import { Bookcase, BoxArt, boxLayoutId } from "./bookcase"
import { type BoxLook, boxLook } from "./bookcase-layout"
import { autoFullscreenWanted, enterFullscreen, isFullscreenKey, withPick } from "./fullscreen"

type Props = {
  catalogue: JackboxPack[]
  streamUrl: string
  /** Where a seat ticket is spent for the stream host's seat cookie (the edge's /_jbx/seat). */
  seatUrl: string
  superuser: boolean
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

const STATE_DOT: Record<ShelfState, string> = {
  idle: "bg-gc-green",
  starting: "bg-gc-blue animate-pulse",
  running: "bg-accent-red-60",
  stopping: "bg-gc-faint animate-pulse",
  resetting: "bg-gc-faint animate-pulse",
  error: "bg-accent-red-60",
  offline: "bg-gc-faint",
}

/* The shelf session ended: get a new one from the main site, signing in there if need be. */
const SIGN_IN = `${SITE_URL}/jackbox/go`

/** Take or keep the seat, then spend its ticket at the stream host. False: no seat cookie. */
async function takeSeat(seatUrl: string): Promise<boolean> {
  const { ticket } = await jackboxApi.join()
  return exchangeSeat(seatUrl, ticket)
}

function packTitle(catalogue: JackboxPack[], id: string | null): string {
  return catalogue.find((p) => p.id === id)?.title ?? "the pack"
}

export function Shelf({ catalogue, streamUrl, seatUrl, superuser }: Readonly<Props>) {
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

  /*
   * A pick shows the screen, starting, in the click itself, and takes it full screen there once:
   * a later status, a reload or someone else's game never does. The start call is not held up.
   */
  const start = useCallback(
    (pack: JackboxPack) => {
      flushSync(() => setPick(pack.id))
      if (autoFullscreenWanted()) enterFullscreen(screen.current)
      void act(`start:${pack.id}`, () => jackboxApi.start(pack.id)).finally(() => setPick(null))
    },
    [act]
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

  const shown = withPick(status, pick)
  const state = shown?.state ?? null
  const installed = status ? new Set(status.packs) : null
  const loaded = shown?.pack ?? null
  const loadedPack = catalogue.find((p) => p.id === loaded) ?? null

  return (
    <Frame indicator={<Indicator status={status} reconnecting={reconnecting} problem={problem} />}>
      {shown && state !== "idle" && state !== "offline" && (
        <Stage
          screen={screen}
          status={shown}
          title={packTitle(catalogue, loaded)}
          pack={loadedPack}
          streamUrl={streamUrl}
          joined={joined && shown.seated}
          full={full}
          busy={busy}
          onJoin={join}
          onLeave={leave}
          onStop={() => act("stop", jackboxApi.stop)}
          onRestart={() => act("restart", jackboxApi.restart)}
          moderation={
            superuser && shown.canModerate ? (
              <Moderation status={shown} busy={busy} act={act} />
            ) : null
          }
        />
      )}

      <section aria-label="The shelf">
        <Bookcase
          packs={catalogue}
          installed={installed}
          loaded={state === "idle" || state === "offline" ? null : loaded}
          disabled={!status?.canStart || busy !== null}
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
    mark = <span className={`size-2 rounded-full ${STATE_DOT.offline}`} aria-hidden="true" />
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
  title,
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
  title: string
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

  useEffect(() => {
    if (!joined) setPseudoFull(false)
  }, [joined])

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
    <section aria-label="Now playing" className="pb-10">
      <div className="rounded-lg bg-[#1c1c1d] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_18px_36px_-24px_rgba(0,0,0,0.7)] sm:p-3">
        <div
          ref={wrap}
          className={
            pseudoFull
              ? "fixed inset-0 z-50 h-dvh w-dvw bg-black"
              : "relative aspect-video w-full overflow-hidden rounded-md bg-[#0c0c0d] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05),inset_0_0_80px_rgba(0,0,0,0.9)]"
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
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-6 text-center text-gc-paper">
              {look && pack && (
                <motion.div
                  layoutId={boxLayoutId(pack.id)}
                  initial={false}
                  animate={{ y: state === "stopping" || state === "resetting" ? -16 : 0 }}
                  transition={{ duration: 0.3, ease: SNAP }}
                  className="h-20 shrink-0 sm:h-44 lg:h-60"
                  style={{ aspectRatio: `${look.width} / ${look.height}` }}
                  aria-hidden="true"
                >
                  <BoxArt look={look} />
                </motion.div>
              )}
              <StageMessage
                state={state}
                title={title}
                error={status.error}
                full={full}
                cap={status.cap}
                onJoin={onJoin}
              />
              <output className="sr-only">
                {title}: {STATE_LABEL[state]}
              </output>
            </div>
          )}
        </div>
        <Deck state={state} look={look} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-4">
        <div className="flex flex-wrap items-center gap-2">{moderation}</div>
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

/** The front of the machine under the screen: a power light and the slot the box went into. */
function Deck({ state, look }: Readonly<{ state: ShelfState; look: BoxLook | null }>) {
  const inSlot = look && state !== "stopping" && state !== "resetting"
  return (
    <div className="flex items-center gap-3 px-1 pt-2 sm:pt-3" aria-hidden="true">
      <span className={`size-1.5 shrink-0 rounded-full ${STATE_DOT[state]}`} />
      <span className="relative mx-auto flex h-2.5 w-2/5 max-w-xs items-center justify-center rounded-full bg-black shadow-[inset_0_1px_2px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.07)]">
        {inSlot && (
          <span
            className="h-1 w-[86%] rounded-full opacity-80"
            style={{ background: look.palette.bg }}
          />
        )}
      </span>
      <span className="flex shrink-0 gap-0.5">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="h-2.5 w-0.5 rounded-full bg-white/10" />
        ))}
      </span>
    </div>
  )
}

/* What the screen shows when the stream is not up: a spinner, the join button, or an icon. */
function StageMessage({
  state,
  title,
  error,
  full,
  cap,
  onJoin,
}: Readonly<{
  state: ShelfState
  title: string
  error: string | null
  full: boolean
  cap: number
  onJoin: () => void
}>) {
  switch (state) {
    case "starting":
      return <Spinner size={28} className="text-gc-paper" label={`Loading ${title}`} />
    case "running":
      return full ? (
        <div className="flex items-center gap-3">
          <span
            className="inline-flex size-14 items-center justify-center rounded-lg bg-white/10 text-gc-paper"
            title={`All ${cap} seats are taken`}
          >
            <Users className="size-6" aria-hidden="true" />
            <span className="sr-only">All {cap} seats are taken.</span>
          </span>
          <IconButton
            label="Try again"
            onClick={onJoin}
            className="size-14 bg-gc-paper text-gc-ink hover:bg-gc-paper-dim"
          >
            <RefreshCw className="size-6" aria-hidden="true" />
          </IconButton>
        </div>
      ) : (
        <IconButton
          label="Join (with sound)"
          onClick={onJoin}
          className="size-16 bg-gc-paper text-gc-ink hover:bg-gc-paper-dim"
        >
          <Volume2 className="size-7" aria-hidden="true" />
        </IconButton>
      )
    case "stopping":
    case "resetting":
      return <Spinner size={28} className="text-gc-paper" label="Ejecting" />
    case "error": {
      const said = error ? `The machine hit a problem: ${error}` : "The machine hit a problem"
      return (
        <span title={said} className="inline-flex text-accent-red-60">
          <TriangleAlert className="size-7" aria-hidden="true" />
          <span className="sr-only">{said}</span>
        </span>
      )
    }
    default:
      return null
  }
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
