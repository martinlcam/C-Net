/*
 * Bugcat's voice, made on the spot with Web Audio: there are no sound files. Every sound follows
 * something the visitor did to him, so the browser always has a gesture to allow it, and he is
 * silent until he is first touched.
 */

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
  | "dizzy"

/* a pitch at each point along the sound, the points given from 0 (start) to 1 (end) */
type Glide = [at: number, hz: number][]

type Tone = {
  wave: OscillatorType
  pitch: Glide
  ms: number
  gain: number
  /** Starts this many ms late. */
  after?: number
  /** A band the sound is squeezed through, which gives it a mouth. */
  formant?: number
  /** Cuts everything above this, for the low rumbles. */
  below?: number
  /** Flutters the loudness this many times a second. */
  flutter?: number
}

const MASTER = 0.22
const SILENT = 0.0001

let context: AudioContext | null = null
let master: GainNode | null = null

/* The context can only start inside a gesture, so it is made on his first touch. */
function output(): { ctx: AudioContext; out: GainNode } | null {
  if (!context) {
    const Maker = window.AudioContext
    if (!Maker) return null
    context = new Maker()
    master = context.createGain()
    master.gain.value = MASTER
    master.connect(context.destination)
  }
  if (context.state === "suspended") void context.resume()
  return master ? { ctx: context, out: master } : null
}

/* Quick in, then dying away: no sound of his starts or stops with a click. */
function shaped(ctx: AudioContext, start: number, seconds: number, peak: number) {
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(SILENT, start)
  amp.gain.linearRampToValueAtTime(peak, start + Math.min(0.015, seconds / 4))
  amp.gain.exponentialRampToValueAtTime(SILENT, start + seconds)
  return amp
}

function tone({ wave, pitch, ms, gain, after = 0, formant, below, flutter }: Tone) {
  const audio = output()
  if (!audio) return
  const { ctx, out } = audio
  const start = ctx.currentTime + after / 1000
  const seconds = ms / 1000

  const voice = ctx.createOscillator()
  voice.type = wave
  voice.frequency.setValueAtTime(pitch[0][1], start)
  for (const [at, hz] of pitch.slice(1)) {
    voice.frequency.linearRampToValueAtTime(hz, start + at * seconds)
  }

  let tail: AudioNode = voice
  const through = (node: AudioNode) => {
    tail.connect(node)
    tail = node
  }
  if (formant || below) {
    const filter = ctx.createBiquadFilter()
    filter.type = formant ? "bandpass" : "lowpass"
    filter.frequency.value = formant ?? below ?? 0
    filter.Q.value = formant ? 1.2 : 0.7
    through(filter)
  }
  if (flutter) {
    const depth = ctx.createGain()
    depth.gain.value = 0.45
    const wobble = ctx.createOscillator()
    wobble.frequency.value = flutter
    wobble.connect(depth)
    const fluttered = ctx.createGain()
    fluttered.gain.value = 0.55
    depth.connect(fluttered.gain)
    wobble.start(start)
    wobble.stop(start + seconds)
    through(fluttered)
  }
  through(shaped(ctx, start, seconds, gain))
  tail.connect(out)
  voice.start(start)
  voice.stop(start + seconds)
}

/* A breath of noise above `hz`: the hiss. */
function hiss(ms: number, gain: number, hz: number) {
  const audio = output()
  if (!audio) return
  const { ctx, out } = audio
  const seconds = ms / 1000
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = "highpass"
  filter.frequency.value = hz
  const amp = shaped(ctx, ctx.currentTime, seconds, gain)
  noise.connect(filter)
  filter.connect(amp)
  amp.connect(out)
  noise.start()
}

/* `strength` runs from 0 to 1: how far he fell, or how hard he hit the wall. */
const SOUNDS: Record<BugcatSound, (strength: number) => void> = {
  // a small rising mew as he leaves the ground
  pickup: () =>
    tone({
      wave: "sawtooth",
      pitch: [
        [0, 560],
        [0.55, 900],
        [1, 780],
      ],
      ms: 170,
      gain: 0.9,
      formant: 1500,
    }),
  // a soft thud, heavier after a long drop
  land: (strength) =>
    tone({
      wave: "sine",
      pitch: [
        [0, 170 - 50 * strength],
        [1, 55],
      ],
      ms: 110 + 60 * strength,
      gain: 0.5 + 0.5 * strength,
    }),
  bounce: (strength) =>
    tone({
      wave: "sine",
      pitch: [
        [0, 240],
        [1, 430],
      ],
      ms: 80,
      gain: 0.25 + 0.4 * strength,
    }),
  // two happy chirps
  pat: () => {
    tone({
      wave: "triangle",
      pitch: [
        [0, 720],
        [1, 960],
      ],
      ms: 90,
      gain: 0.6,
    })
    tone({
      wave: "triangle",
      pitch: [
        [0, 900],
        [1, 1240],
      ],
      ms: 110,
      gain: 0.6,
      after: 110,
    })
  },
  // a purr
  love: () =>
    tone({
      wave: "sawtooth",
      pitch: [
        [0, 52],
        [0.5, 58],
        [1, 50],
      ],
      ms: 1600,
      gain: 1,
      below: 420,
      flutter: 24,
    }),
  // woken up: a short grumble
  glare: () =>
    tone({
      wave: "sawtooth",
      pitch: [
        [0, 310],
        [1, 200],
      ],
      ms: 330,
      gain: 0.8,
      formant: 850,
    }),
  // a hiss over a growl
  angry: () => {
    hiss(480, 0.5, 3200)
    tone({
      wave: "sawtooth",
      pitch: [
        [0, 150],
        [1, 105],
      ],
      ms: 480,
      gain: 0.7,
      below: 600,
      flutter: 30,
    })
  },
  // hmph
  sulk: () =>
    tone({
      wave: "triangle",
      pitch: [
        [0, 340],
        [0.3, 360],
        [1, 190],
      ],
      ms: 260,
      gain: 0.7,
    }),
  // a thin, trembling whimper
  shiver: () =>
    tone({
      wave: "triangle",
      pitch: [
        [0, 980],
        [1, 860],
      ],
      ms: 650,
      gain: 0.35,
      flutter: 13,
    }),
  // his head going round
  dizzy: () =>
    tone({
      wave: "sine",
      pitch: [
        [0, 520],
        [0.2, 720],
        [0.4, 520],
        [0.6, 720],
        [0.8, 520],
        [1, 430],
      ],
      ms: 800,
      gain: 0.4,
    }),
}

export function bugcatSound(name: BugcatSound, strength = 0) {
  try {
    SOUNDS[name](Math.min(1, Math.max(0, strength)))
  } catch {
    // a browser that will not make sound: he carries on in silence
  }
}
