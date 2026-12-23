"use client"

import type { JackboxPack } from "@cnet/core/jackbox/packs"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Maximize2, Minimize2, RotateCcw, Square, Volume2 } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { caption, ErrorNote, SNAP } from "@/app/cnet/dashboard/_components/dash-page"
import { Spinner } from "@/components/Spinner"
import { JackboxApiError, type JackboxStatus, jackboxApi, type ShelfState } from "@/lib/jackbox-api"
import { SITE_URL } from "@/lib/site"
import { Button } from "@/stories/button/button"

type Props = {
  catalogue: JackboxPack[]
  streamUrl: string
  viewerName: string | null
  superuser: boolean
}

const POLL_MS = 3_000
const SOUND_HINT_MS = 5_000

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

/* each case's spine colour, from the site's palette */
const SPINES = [
  "bg-gc-violet",
  "bg-gc-blue",
  "bg-gc-green",
  "bg-gc-heat-2",
  "bg-gc-heat-1",
  "bg-gc-heat-3",
]

const SIGN_IN = `${SITE_URL}/auth/signin?callbackUrl=/jackbox/go`

function packTitle(catalogue: JackboxPack[], id: string | null): string {
  return catalogue.find((p) => p.id === id)?.title ?? "the pack"
}

export function Shelf({ catalogue, streamUrl, viewerName, superuser }: Readonly<Props>) {
  const [status, setStatus] = useState<JackboxStatus | null>(null)
  const [reconnecting, setReconnecting] = useState(false)
  const [signedOut, setSignedOut] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [joined, setJoined] = useState(false)
  const [full, setFull] = useState(false)
  const joinedAt = useRef(0)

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
        setProblem(error instanceof Error ? error.message : "That did not work.")
      } finally {
        setBusy(null)
        void refresh()
      }
    },
    [refresh]
  )

  const join = useCallback(async () => {
    setProblem(null)
    setFull(false)
    try {
      await jackboxApi.join()
      joinedAt.current = Date.now()
      setJoined(true)
    } catch (error) {
      if (error instanceof JackboxApiError && error.message === "full") setFull(true)
      else setProblem(error instanceof Error ? error.message : "Could not take a seat.")
    }
  }, [])

  const leave = useCallback(() => {
    setJoined(false)
    jackboxApi.leave()
  }, [])

  useSeat(joined, setJoined, setFull)

  if (signedOut) {
    return (
      <Frame viewerName={viewerName} status={null} reconnecting={false}>
        <div className="rounded-lg bg-gc-surface px-6 py-10 text-center">
          <p className="text-pretty text-gc-ink">Your sign-in has ended.</p>
          <Button asChild className="mt-4">
            <a href={SIGN_IN}>Sign in again</a>
          </Button>
        </div>
      </Frame>
    )
  }

  const state = status?.state ?? null
  const installed = new Set(status?.packs ?? [])
  const shown = status ? catalogue.filter((p) => installed.has(p.id)) : catalogue
  const loaded = status?.pack ?? null

  return (
    <Frame viewerName={viewerName} status={status} reconnecting={reconnecting}>
      {problem && (
        <div className="pb-4">
          <ErrorNote>{problem}</ErrorNote>
        </div>
      )}

      {status && state !== "idle" && state !== "offline" && (
        <Stage
          status={status}
          title={packTitle(catalogue, loaded)}
          mark={catalogue.find((p) => p.id === loaded)?.mark ?? "?"}
          streamUrl={streamUrl}
          joined={joined && status.seated}
          full={full}
          busy={busy}
          onJoin={join}
          onLeave={leave}
          onStop={() => act("stop", jackboxApi.stop)}
          onRestart={() => act("restart", jackboxApi.restart)}
        />
      )}

      {state === "offline" && (
        <div className="mb-8 rounded-lg bg-gc-surface px-6 py-8">
          <p className="text-pretty font-medium">The game machine is offline.</p>
          <p className="text-pretty mt-1 text-gc-faint text-sm">
            It has not checked in for the last minute, so nothing can start. If it stays like this,
            tell Martin.
          </p>
        </div>
      )}

      <section aria-labelledby="shelf-title">
        <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4">
          <h2 id="shelf-title" className={caption}>
            The shelf
          </h2>
          <p className="text-pretty text-gc-faint text-sm">
            {status === null
              ? "Checking the machine…"
              : status.canStart
                ? "Pick a pack to start it. Whoever starts it holds the controller."
                : state === "offline"
                  ? "Nothing can start while the machine is offline."
                  : `${status.owner ?? "Someone"} has ${packTitle(catalogue, loaded)} in. One pack at a time.`}
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {shown.map((pack, i) => (
            <li key={pack.id}>
              <Cartridge
                pack={pack}
                spine={SPINES[i % SPINES.length]}
                loaded={pack.id === loaded}
                disabled={!status?.canStart || busy !== null}
                starting={busy === `start:${pack.id}`}
                onStart={() => act(`start:${pack.id}`, () => jackboxApi.start(pack.id))}
              />
            </li>
          ))}
        </ul>
      </section>

      {superuser && status?.canModerate && <Moderation status={status} busy={busy} act={act} />}
    </Frame>
  )
}

/** Keep the seat: refresh it every 20 s while the page is visible; give it back on pagehide. */
function useSeat(joined: boolean, setJoined: (v: boolean) => void, setFull: (v: boolean) => void) {
  useEffect(() => {
    if (!joined) return
    let stopped = false
    const keep = () => {
      if (stopped || document.visibilityState !== "visible") return
      jackboxApi.join().catch((error: unknown) => {
        if (error instanceof JackboxApiError && error.status === 409) {
          setJoined(false)
          if (error.message === "full") setFull(true)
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
  }, [joined, setJoined, setFull])
}

function Frame({
  viewerName,
  status,
  reconnecting,
  children,
}: Readonly<{
  viewerName: string | null
  status: JackboxStatus | null
  reconnecting: boolean
  children: React.ReactNode
}>) {
  const reduce = useReducedMotion()
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col px-5 pt-10 pb-16 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-8">
        <div>
          <p className={`${caption} mb-2`}>
            Game night{viewerName ? ` · signed in as ${viewerName}` : ""}
          </p>
          <h1 className="font-semibold text-3xl leading-none tracking-tight sm:text-4xl">
            Jackbox
          </h1>
        </div>
        {status && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex h-9 items-center gap-2 rounded-lg bg-gc-surface px-3">
              <span
                className={`size-2 rounded-full ${STATE_DOT[status.state]}`}
                aria-hidden="true"
              />
              {reconnecting ? "Reconnecting" : STATE_LABEL[status.state]}
            </span>
            {status.state !== "idle" && status.state !== "offline" && (
              <span className="inline-flex h-9 items-center rounded-lg bg-gc-surface px-3 text-gc-faint">
                {status.seatsUsed} of {status.cap} seats
              </span>
            )}
          </div>
        )}
      </header>
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: SNAP }}
      >
        {children}
      </motion.div>
    </main>
  )
}

function Cartridge({
  pack,
  spine,
  loaded,
  disabled,
  starting,
  onStart,
}: Readonly<{
  pack: JackboxPack
  spine: string
  loaded: boolean
  disabled: boolean
  starting: boolean
  onStart: () => void
}>) {
  return (
    <button
      type="button"
      onClick={onStart}
      disabled={disabled}
      aria-label={`Start ${pack.title}`}
      className={`group relative flex aspect-[3/4] w-full flex-col overflow-hidden rounded-lg bg-gc-surface text-left outline-none transition-[transform,background-color,box-shadow,opacity] duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)] enabled:hover:-translate-y-1 enabled:hover:bg-gc-surface-hover disabled:cursor-default ${
        loaded ? "shadow-[0_0_0_2px_var(--color-gc-ink)]" : ""
      } ${disabled && !loaded ? "opacity-60" : ""}`}
    >
      <span className={`h-2 w-full ${spine}`} aria-hidden="true" />
      <span className="flex flex-1 items-center justify-center px-3">
        <span className="font-semibold text-5xl tracking-tight sm:text-6xl">{pack.mark}</span>
      </span>
      <span className="flex items-end justify-between gap-2 px-3 pb-3">
        <span className="min-w-0">
          <span className={`${caption} block`}>
            {pack.kind === "party-pack" ? "Party Pack" : "Standalone"}
          </span>
          <span className="block truncate font-medium text-sm">{pack.title}</span>
        </span>
        {starting && <Spinner size={18} className="shrink-0 text-gc-ink" />}
        {loaded && !starting && (
          <span className="shrink-0 rounded-full bg-gc-ink px-2 py-0.5 font-mono text-[10px] text-gc-paper uppercase">
            In
          </span>
        )}
      </span>
    </button>
  )
}

function Stage({
  status,
  title,
  mark,
  streamUrl,
  joined,
  full,
  busy,
  onJoin,
  onLeave,
  onStop,
  onRestart,
}: Readonly<{
  status: JackboxStatus
  title: string
  mark: string
  streamUrl: string
  joined: boolean
  full: boolean
  busy: string | null
  onJoin: () => void
  onLeave: () => void
  onStop: () => void
  onRestart: () => void
}>) {
  const reduce = useReducedMotion()
  const wrap = useRef<HTMLDivElement>(null)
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
  }, [])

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

  const who = status.youAreOwner
    ? "You started it, so you hold the controller."
    : `${status.owner ?? "Someone"} started it and holds the controller. Everyone else watches.`

  return (
    <section aria-label="Now playing" className="pb-10">
      <div
        ref={wrap}
        className={
          pseudoFull
            ? "fixed inset-0 z-50 h-dvh w-dvw bg-black"
            : "relative aspect-video w-full overflow-hidden rounded-lg bg-gc-ink"
        }
      >
        {joined && live ? (
          <>
            <iframe
              title={`${title}, live`}
              src={streamUrl}
              sandbox="allow-scripts allow-same-origin allow-pointer-lock"
              allow="autoplay; fullscreen"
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
                  <span className="inline-flex items-center gap-2 rounded-lg bg-black/70 px-3 py-2 text-sm text-white">
                    <Volume2 className="size-4" aria-hidden="true" />
                    No sound? Tap the picture.
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
            {pseudoFull && (
              <>
                <p className="text-pretty pointer-events-none absolute inset-x-0 bottom-4 text-center text-sm text-white/70 landscape:hidden">
                  Turn your phone sideways for a bigger picture.
                </p>
                <button
                  type="button"
                  onClick={() => setPseudoFull(false)}
                  className="absolute top-3 right-3 inline-flex size-10 items-center justify-center rounded-lg bg-black/60 text-white outline-none focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]"
                  aria-label="Leave full screen"
                >
                  <Minimize2 className="size-4" />
                </button>
              </>
            )}
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-6 text-center text-gc-paper">
            <motion.div
              key={state}
              initial={
                reduce
                  ? false
                  : { y: state === "stopping" || state === "resetting" ? 0 : -24, opacity: 0 }
              }
              animate={{
                y: state === "stopping" || state === "resetting" ? -24 : 0,
                opacity: 1,
              }}
              transition={{ duration: 0.3, ease: SNAP }}
              className="flex h-20 w-16 items-center justify-center rounded-lg bg-gc-paper font-semibold text-2xl text-gc-ink sm:h-28 sm:w-20 sm:text-3xl"
              aria-hidden="true"
            >
              {mark}
            </motion.div>
            <StageMessage
              state={state}
              title={title}
              error={status.error}
              full={full}
              cap={status.cap}
              onJoin={onJoin}
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
        <p className="text-pretty max-w-xl text-gc-faint text-sm">
          {title}. {who} Play along on your phone at jackbox.tv with the room code on screen.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {joined && live && (
            <>
              <Button variant="secondary" size="sm" onClick={toggleFullscreen}>
                {realFull || pseudoFull ? (
                  <Minimize2 className="size-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="size-4" aria-hidden="true" />
                )}
                Full screen
              </Button>
              <Button variant="ghost" size="sm" onClick={onLeave}>
                Stop watching
              </Button>
            </>
          )}
          {status.canStop && state === "error" && (
            <Button variant="secondary" size="sm" onClick={onRestart} disabled={busy !== null}>
              <RotateCcw className="size-4" aria-hidden="true" />
              Restart
            </Button>
          )}
          {status.canStop && (
            <Button variant="destructive" size="sm" onClick={onStop} disabled={busy !== null}>
              <Square className="size-3.5" aria-hidden="true" />
              Eject
            </Button>
          )}
        </div>
      </div>
      <p className="text-pretty pt-2 text-gc-faint text-xs sm:hidden">
        One phone cannot be the screen and the controller at once: watch here on a laptop or TV, and
        play on your phone.
      </p>
    </section>
  )
}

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
      return (
        <div className="flex items-center gap-3 text-sm">
          <Spinner size={20} className="text-gc-paper" />
          Loading {title}. This takes a minute or so.
        </div>
      )
    case "running":
      return full ? (
        <p className="text-pretty max-w-sm text-sm">
          All {cap} seats are taken. A seat frees up within a minute of someone leaving.
          <button
            type="button"
            onClick={onJoin}
            className="mt-3 block w-full underline underline-offset-4"
          >
            Try again
          </button>
        </p>
      ) : (
        <Button
          size="lg"
          onClick={onJoin}
          className="bg-gc-paper text-gc-ink hover:bg-gc-paper-dim"
        >
          <Volume2 className="size-5" aria-hidden="true" />
          Join (with sound)
        </Button>
      )
    case "stopping":
    case "resetting":
      return (
        <div className="flex items-center gap-3 text-sm">
          <Spinner size={20} className="text-gc-paper" />
          Ejecting. The machine resets in about a minute, then the shelf is free.
        </div>
      )
    case "error":
      return (
        <p className="text-pretty max-w-md text-sm">
          The machine hit a problem{error ? `: ${error}` : "."} Restart tries the same pack again.
        </p>
      )
    default:
      return null
  }
}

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
  const running = status.state !== "idle" && status.state !== "offline"
  if (!running) return null
  return (
    <section aria-labelledby="mod-title" className="mt-10 rounded-lg bg-gc-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="mod-title" className={caption}>
          Seats · superuser
        </h2>
        <Button
          variant="outline"
          size="sm"
          disabled={busy !== null}
          onClick={() => act("recheck", jackboxApi.recheck)}
        >
          Recheck everyone
        </Button>
      </div>
      {holders.length === 0 ? (
        <p className="text-pretty pt-3 text-gc-faint text-sm">Nobody is watching.</p>
      ) : (
        <ul className="pt-3">
          {holders.map((email) => (
            <li key={email} className="flex items-center justify-between gap-3 py-1.5 text-sm">
              <span className="truncate font-mono text-xs">{email}</span>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy !== null}
                onClick={() => act(`kick:${email}`, () => jackboxApi.kick(email))}
              >
                Drop seat
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-pretty pt-3 text-gc-faint text-xs">
        Dropping a seat stops new connections; Recheck then closes that person&apos;s open stream.
      </p>
    </section>
  )
}
