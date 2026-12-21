/*
 * The piano roll's backing: a kick and a bass under the monk, synthesised here with no samples.
 * It is the page's own code, not MonkSynth's, and runs in the same worklet as the monk, after him
 * in each block, so the live loop and the WAV export play it at the same frames as his notes.
 *
 * The kick is a sine whose pitch drops from 150 Hz to 48 Hz with a click of noise on top, gone
 * after 180 ms. The bass is one voice: a sine with a low-passed saw over it, so its low notes
 * still show on small speakers, with a short attack and release.
 */

export type BackingEvent =
  | { kind: "kick"; frame: number; level: number }
  | { kind: "bassOn"; frame: number; note: number; level: number }
  | { kind: "bassOff"; frame: number }

export const KICK_START_HZ = 150
export const KICK_END_HZ = 48
export const KICK_SECONDS = 0.18
/** the kick's and the bass's peak at level 1, under the monk's */
const KICK_GAIN = 0.3
const BASS_GAIN = 0.17
const KICK_SWEEP = 0.03
const KICK_DECAY = 0.07
const KICK_FADE = 0.02
const CLICK_DECAY = 0.0008
const BASS_ATTACK = 0.004
const BASS_RELEASE = 0.03
const BASS_CUTOFF = 280

type Pending = BackingEvent & { seq: number }

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)
/* order at one frame: a bass note ends before the next begins */
const rank = (e: BackingEvent) => (e.kind === "bassOff" ? 0 : 1)

export class BackingSynth {
  private pending: Pending[] = []
  private seq = 0
  // the kick: samples since it was struck (-1 when silent), its phase and level
  private kickAt = -1
  private kickPhase = 0
  private kickLevel = 0
  private noise = 0x12345
  // the bass: pitch, phases, the filter's two poles, the envelope and where it is heading
  private bassHz = 0
  private bassLevel = 0
  private sinePhase = 0
  private sawPhase = 0
  private lp1 = 0
  private lp2 = 0
  private env = 0
  private gate = false

  constructor(readonly sampleRate: number) {}

  schedule(ev: BackingEvent): void {
    this.pending.push({ ...ev, seq: this.seq++ })
  }

  clearScheduled(): void {
    this.pending = []
  }

  /** Let the bass go; a kick already struck rings out its 180 ms. */
  allOff(): void {
    this.gate = false
  }

  private apply(ev: BackingEvent): void {
    if (ev.kind === "kick") {
      this.kickAt = 0
      this.kickPhase = 0
      this.kickLevel = ev.level
    } else if (ev.kind === "bassOn") {
      this.bassHz = hz(ev.note)
      this.bassLevel = ev.level
      this.gate = true
    } else {
      this.gate = false
    }
  }

  /** Add n frames of the backing, from absolute frame startFrame, into the outputs. */
  process(outL: Float32Array, outR: Float32Array, n: number, startFrame = 0): void {
    const end = startFrame + n
    const due: Pending[] = []
    if (this.pending.length > 0) {
      const later: Pending[] = []
      for (const p of this.pending) (p.frame < end ? due : later).push(p)
      this.pending = later
      due.sort((a, b) => a.frame - b.frame || rank(a) - rank(b) || a.seq - b.seq)
    }
    const sr = this.sampleRate
    const kickFrames = Math.round(KICK_SECONDS * sr)
    const fadeFrames = KICK_FADE * sr
    const attackStep = 1 / (BASS_ATTACK * sr)
    const releaseStep = 1 / (BASS_RELEASE * sr)
    const lpA = 1 - Math.exp((-2 * Math.PI * BASS_CUTOFF) / sr)
    let next = 0
    for (let i = 0; i < n; i++) {
      while (next < due.length && Math.max(0, Math.floor(due[next].frame - startFrame)) <= i)
        this.apply(due[next++])
      let s = 0
      if (this.kickAt >= 0) {
        const t = this.kickAt / sr
        const f = KICK_END_HZ + (KICK_START_HZ - KICK_END_HZ) * Math.exp(-t / KICK_SWEEP)
        this.kickPhase += (2 * Math.PI * f) / sr
        const left = kickFrames - this.kickAt
        const fade = left < fadeFrames ? left / fadeFrames : 1
        this.noise = (this.noise * 1103515245 + 12345) >>> 0
        const click = ((this.noise / 0xffffffff) * 2 - 1) * 0.4 * Math.exp(-t / CLICK_DECAY)
        s +=
          KICK_GAIN *
          this.kickLevel *
          (Math.sin(this.kickPhase) * Math.exp(-t / KICK_DECAY) * fade + click)
        if (++this.kickAt >= kickFrames) this.kickAt = -1
      }
      if (this.gate) this.env = Math.min(1, this.env + attackStep)
      else this.env = Math.max(0, this.env - releaseStep)
      if (this.env > 0) {
        const inc = this.bassHz / sr
        this.sinePhase = (this.sinePhase + inc) % 1
        this.sawPhase = (this.sawPhase + inc) % 1
        this.lp1 += lpA * (this.sawPhase * 2 - 1 - this.lp1)
        this.lp2 += lpA * (this.lp1 - this.lp2)
        const tone = 0.7 * Math.sin(2 * Math.PI * this.sinePhase) + 0.6 * this.lp2
        s += BASS_GAIN * this.bassLevel * this.env * tone
      }
      outL[i] += s
      if (outR !== outL) outR[i] += s
    }
    while (next < due.length) this.apply(due[next++])
  }
}
