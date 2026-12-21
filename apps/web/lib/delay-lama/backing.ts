/*
 * The piano roll's backing: a kick and a bass under the monk, synthesised here with no samples.
 * It is the page's own code, not MonkSynth's, and runs in the same worklet as the monk, after him
 * in each block, so the live loop and the WAV export play it at the same frames as his notes.
 *
 * The kick is a sine whose pitch drops from 150 Hz to 48 Hz with a click of noise on top, gone
 * after 180 ms. The bass is one voice: a sine with a low-passed saw over it, so its low notes
 * still show on small speakers, with a short attack and release.
 *
 * The bass can pump under the kick, as the record's does: a pump event at each kick's frame
 * pulls the bass down by its depth along a fixed curve, measured from the record's drop. The
 * bass starts to fall 45 ms before the kick, is all the way down at it, stays down to 110 ms and
 * is back to full by 185 ms, both ramps straight in amplitude. It is a gain the events set, not a
 * detector, so the live loop and the export pump alike; the pumps are scheduled with the rest of
 * the pass, which is what lets the fall start before its kick.
 */

export type BackingEvent =
  | { kind: "kick"; frame: number; level: number }
  | { kind: "bassOn"; frame: number; note: number; level: number }
  | { kind: "bassOff"; frame: number }
  /** duck the bass around this frame: depth 0 (none) to 1 (silent at the bottom) */
  | { kind: "pump"; frame: number; depth: number }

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
/** the pump's curve: the fall before the kick, the time held down after it, the rise back */
export const PUMP_FALL = 0.045
export const PUMP_HOLD = 0.11
export const PUMP_RISE = 0.075

/** The bass's gain at t seconds from a pump of this depth's kick (negative before it). */
export function pumpGain(t: number, depth: number): number {
  if (t < -PUMP_FALL || t >= PUMP_HOLD + PUMP_RISE) return 1
  if (t < 0) return 1 - (depth * (t + PUMP_FALL)) / PUMP_FALL
  if (t < PUMP_HOLD) return 1 - depth
  return 1 - depth * (1 - (t - PUMP_HOLD) / PUMP_RISE)
}

type Pump = { frame: number; depth: number }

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
  // the pumps scheduled, past ones dropped once their curve is over, in frame order
  private pumps: Pump[] = []
  /** the frame the next block starts at, so a clear knows which pumps are still to come */
  private nextFrame = 0

  constructor(readonly sampleRate: number) {}

  schedule(ev: BackingEvent): void {
    if (ev.kind === "pump") {
      if (ev.depth > 0) this.addPump({ frame: ev.frame, depth: Math.min(1, ev.depth) })
      return
    }
    this.pending.push({ ...ev, seq: this.seq++ })
  }

  private addPump(p: Pump): void {
    let i = this.pumps.length
    while (i > 0 && this.pumps[i - 1].frame > p.frame) i--
    this.pumps.splice(i, 0, p)
  }

  /*
   * Drop what has not played; a pump whose kick has passed finishes its curve. The pumps go now,
   * not at the next block: the page sends a clear and then the next pass at once, and the
   * worklet can take both before it renders again, so a deferred clear would drop the new pumps.
   */
  clearScheduled(): void {
    this.pending = []
    this.pumps = this.pumps.filter((p) => p.frame < this.nextFrame)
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
    } else if (ev.kind === "bassOff") {
      this.gate = false
    }
  }

  /** Add n frames of the backing, from absolute frame startFrame, into the outputs. */
  process(outL: Float32Array, outR: Float32Array, n: number, startFrame = 0): void {
    const end = startFrame + n
    this.nextFrame = end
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
    // pumps whose rise ended before this block are done
    const riseFrames = (PUMP_HOLD + PUMP_RISE) * sr
    let gone = 0
    while (gone < this.pumps.length && this.pumps[gone].frame + riseFrames <= startFrame) gone++
    if (gone > 0) this.pumps.splice(0, gone)
    const pumps = this.pumps
    const fallFrames = PUMP_FALL * sr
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
        let pump = 1
        const f = startFrame + i
        for (const p of pumps) {
          if (p.frame - fallFrames > f) break
          pump = Math.min(pump, pumpGain((f - p.frame) / sr, p.depth))
        }
        s += BASS_GAIN * this.bassLevel * this.env * tone * pump
      }
      outL[i] += s
      if (outR !== outL) outR[i] += s
    }
    while (next < due.length) this.apply(due[next++])
  }
}
