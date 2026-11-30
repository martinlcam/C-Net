/*
 * Bugcat's voice: recordings of real cats, credited on the attributions page. Every sound follows
 * something the visitor did to him, so the browser always has a gesture to allow it, and he is
 * silent until he is first touched.
 */

type Clip = "mew" | "chirp" | "purr" | "grumble" | "hiss" | "hmph" | "whimper" | "thud"

export type BugcatSound =
  | "pickup"
  | "land"
  | "bounce"
  | "pat"
  | "love"
  | "glare"
  | "angry"
  | "sulk"
  | "shiver"

/* `strength` runs from 0 to 1: how far he fell, or how hard he hit the wall. */
type Play = { clip: Clip; gain: (strength: number) => number; rate?: number; voiced: boolean }

const SOUNDS: Record<BugcatSound, Play> = {
  pickup: { clip: "mew", gain: () => 0.7, voiced: true },
  // heavier after a long drop
  land: { clip: "thud", gain: (strength) => 0.35 + 0.65 * strength, voiced: false },
  // the same thud, lighter and higher, off the side of the page
  bounce: { clip: "thud", gain: (strength) => 0.2 + 0.4 * strength, rate: 1.6, voiced: false },
  pat: { clip: "chirp", gain: () => 0.9, voiced: true },
  love: { clip: "purr", gain: () => 1, voiced: true },
  glare: { clip: "grumble", gain: () => 0.6, voiced: true },
  angry: { clip: "hiss", gain: () => 0.9, voiced: true },
  sulk: { clip: "hmph", gain: () => 0.7, voiced: true },
  shiver: { clip: "whimper", gain: () => 0.6, voiced: true },
}

const CLIPS = [...new Set(Object.values(SOUNDS).map((sound) => sound.clip))]
const MASTER = 0.5
const CUT_S = 0.06

let files: Map<Clip, Promise<ArrayBuffer>> | null = null
let context: AudioContext | null = null
let master: GainNode | null = null
const clips = new Map<Clip, AudioBuffer>()
/* he has one voice: a new call cuts the last one short, so calls never pile up */
let speaking: { source: AudioBufferSourceNode; amp: GainNode } | null = null

/** Fetches the recordings ahead of his first touch, so the first sound is not late. */
export function loadBugcatSounds() {
  if (files) return
  files = new Map(
    CLIPS.map((clip) => [
      clip,
      fetch(`/sounds/bugcat-${clip}.mp3`).then((response) => response.arrayBuffer()),
    ])
  )
}

/**
 * Starts the sound engine. A browser only allows this inside a press or a release, so it is
 * called from both; sounds asked for before it has run are dropped, not played late.
 */
export function wakeBugcatSounds() {
  if (context) {
    if (context.state === "suspended") void context.resume()
    return
  }
  if (!window.AudioContext) return
  loadBugcatSounds()
  const ctx = new AudioContext()
  context = ctx
  master = ctx.createGain()
  master.gain.value = MASTER
  master.connect(ctx.destination)
  for (const [clip, file] of files ?? []) {
    file
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then((buffer) => clips.set(clip, buffer))
      .catch(() => {
        // a recording that will not load or decode: that one sound stays silent
      })
  }
}

export function bugcatSound(name: BugcatSound, strength = 0) {
  const { clip, gain, rate = 1, voiced } = SOUNDS[name]
  const buffer = clips.get(clip)
  if (!context || !master || !buffer || context.state !== "running") return

  const now = context.currentTime
  if (voiced && speaking) {
    speaking.amp.gain.setTargetAtTime(0, now, CUT_S / 3)
    speaking.source.stop(now + CUT_S)
  }
  const source = context.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = rate
  const amp = context.createGain()
  amp.gain.value = gain(Math.min(1, Math.max(0, strength)))
  source.connect(amp)
  amp.connect(master)
  source.start(now)
  if (voiced) speaking = { source, amp }
}

/** Stops whatever he is saying: a purr does not outlast the mood it belongs to. */
export function hushBugcat() {
  if (!context || !speaking) return
  speaking.amp.gain.setTargetAtTime(0, context.currentTime, CUT_S / 3)
  speaking.source.stop(context.currentTime + CUT_S)
  speaking = null
}
