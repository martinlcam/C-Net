/*
 * The piano roll's backing: a kick and a bass under the monk, synthesised here with no samples.
 * It is the page's own code, not MonkSynth's, and runs in the same worklet as the monk, after him
 * in each block, so the live loop and the WAV export play it at the same frames as his notes.
 *
 * Both are voiced to carry on a laptop's or a phone's speaker, which plays next to nothing under
 * 200 to 400 Hz, and to keep their low end for anything larger.
 *
 * The kick is a sine whose pitch drops from 280 Hz through 150 to 48 Hz, as the record's sweeps
 * from above 250, driven into a soft clip so its attack carries harmonics, with a beater on top:
 * a burst of noise around 2 kHz that rings a few ms. It is gone after 180 ms.
 *
 * The bass is one voice with a short attack and release: a sine for the low end, and over it a
 * buzz, as the record's bass has: a saw at the note and one an octave up, their lows taken out
 * under 200 Hz (the sine is the low end) and their top rounded off at 1.8 kHz. The buzz's
 * harmonics are what a small speaker plays of a 41 Hz note, and enough to follow its pitch by.
 * The pump ducks the whole voice, buzz and all.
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

export const KICK_START_HZ = 280
export const KICK_BODY_HZ = 150
export const KICK_END_HZ = 48
export const KICK_SECONDS = 0.18
/** the kick's and the bass's level at level 1, under the monk's */
const KICK_GAIN = 0.3
const BASS_GAIN = 0.17
/** the kick's pitch falls fast from its start to its body, then slowly to its end */
const KICK_PUNCH = 0.012
const KICK_SWEEP = 0.03
const KICK_DECAY = 0.07
const KICK_FADE = 0.02
/** how hard the kick's sine is pushed into its soft clip, tanh(drive x) / drive, and the gain
 * after it that keeps the low end it had unclipped */
const KICK_DRIVE = 2
const KICK_BODY = 1.45
/** the beater: noise through a band-pass at this pitch and width, with this decay and level */
const CLICK_HZ = 2000
const CLICK_Q = 0.7
const CLICK_ATTACK = 0.0005
const CLICK_DECAY = 0.006
const CLICK_GAIN = 0.9
const BASS_ATTACK = 0.004
const BASS_RELEASE = 0.03
/** the bass's sine and its buzz; the octave saw against the note's, set half a cycle off so
 * their steps never fall together; and the band the buzz is kept to */
const BASS_SINE = 0.37
const BASS_SAW = 1.4
const BASS_OCTAVE = 1
const BASS_OCTAVE_PHASE = 0.5
const BUZZ_LOW_HZ = 200
const BUZZ_HIGH_HZ = 1800
/*
 * A saw kept to its upper harmonics is a row of spikes, a high peak for its loudness. All-pass
 * stages turning around this pitch spread each spike over a few ms: the same harmonics at the
 * same levels, some 5 dB less peak, which is the room the buzz needs under the monk.
 */
const SMEAR_HZ = 500
const SMEAR_STAGES = 4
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

/* the rounding of a saw's step over the two samples around it, so it does not alias (polyBLEP) */
function blep(phase: number, inc: number): number {
  if (phase < inc) {
    const x = phase / inc
    return x + x - x * x - 1
  }
  if (phase > 1 - inc) {
    const x = (phase - 1) / inc
    return x * x + x + x + 1
  }
  return 0
}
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
  // the beater's band-pass: its last two inputs and outputs
  private cx1 = 0
  private cx2 = 0
  private cy1 = 0
  private cy2 = 0
  // the bass: pitch, phase, the buzz's filters (two poles up, two down, then the smear), the
  // envelope and where it is heading
  private bassHz = 0
  private bassLevel = 0
  private phase = 0
  private hp1 = 0
  private hp2 = 0
  private lp1 = 0
  private lp2 = 0
  private smearIn = new Float64Array(SMEAR_STAGES)
  private smearOut = new Float64Array(SMEAR_STAGES)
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
      this.cx1 = this.cx2 = this.cy1 = this.cy2 = 0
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
    const hpA = 1 - Math.exp((-2 * Math.PI * BUZZ_LOW_HZ) / sr)
    const lpA = 1 - Math.exp((-2 * Math.PI * BUZZ_HIGH_HZ) / sr)
    const smearTan = Math.tan((Math.PI * SMEAR_HZ) / sr)
    const smear = (smearTan - 1) / (smearTan + 1)
    // the beater's band-pass (a biquad, peak gain 1), and its noise scaled so the band holds
    // the same energy at any sample rate
    const w = (2 * Math.PI * CLICK_HZ) / sr
    const alpha = Math.sin(w) / (2 * CLICK_Q)
    const cb = alpha / (1 + alpha)
    const ca1 = (-2 * Math.cos(w)) / (1 + alpha)
    const ca2 = (1 - alpha) / (1 + alpha)
    const noiseGain = CLICK_GAIN * Math.sqrt(sr / 48000)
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
        const f =
          KICK_END_HZ +
          (KICK_BODY_HZ - KICK_END_HZ) * Math.exp(-t / KICK_SWEEP) +
          (KICK_START_HZ - KICK_BODY_HZ) * Math.exp(-t / KICK_PUNCH)
        this.kickPhase += (2 * Math.PI * f) / sr
        const left = kickFrames - this.kickAt
        const fade = left < fadeFrames ? left / fadeFrames : 1
        // clipped after its decay, so the attack is driven and the tail stays a sine
        const body =
          (Math.tanh(KICK_DRIVE * Math.sin(this.kickPhase) * Math.exp(-t / KICK_DECAY)) /
            KICK_DRIVE) *
          KICK_BODY
        this.noise = (this.noise * 1103515245 + 12345) >>> 0
        const white = ((this.noise / 0xffffffff) * 2 - 1) * noiseGain
        const band = cb * (white - this.cx2) - ca1 * this.cy1 - ca2 * this.cy2
        this.cx2 = this.cx1
        this.cx1 = white
        this.cy2 = this.cy1
        this.cy1 = band
        const click = band * (1 - Math.exp(-t / CLICK_ATTACK)) * Math.exp(-t / CLICK_DECAY)
        s += KICK_GAIN * this.kickLevel * (body + click) * fade
        if (++this.kickAt >= kickFrames) this.kickAt = -1
      }
      if (this.gate) this.env = Math.min(1, this.env + attackStep)
      else this.env = Math.max(0, this.env - releaseStep)
      if (this.env > 0) {
        const inc = this.bassHz / sr
        this.phase = (this.phase + inc) % 1
        const sine = Math.sin(2 * Math.PI * this.phase)
        const up = (2 * this.phase + BASS_OCTAVE_PHASE) % 1
        // the saw without its own fundamental, which is the sine's to play
        const saw =
          2 * this.phase -
          1 -
          blep(this.phase, inc) +
          (2 / Math.PI) * sine +
          (2 * up - 1 - blep(up, 2 * inc)) * BASS_OCTAVE
        this.hp1 += hpA * (saw - this.hp1)
        const high = saw - this.hp1
        this.hp2 += hpA * (high - this.hp2)
        this.lp1 += lpA * (high - this.hp2 - this.lp1)
        this.lp2 += lpA * (this.lp1 - this.lp2)
        let buzz = this.lp2
        for (let k = 0; k < SMEAR_STAGES; k++) {
          const out = smear * buzz + this.smearIn[k] - smear * this.smearOut[k]
          this.smearIn[k] = buzz
          this.smearOut[k] = out
          buzz = out
        }
        const tone = BASS_SINE * sine + BASS_SAW * buzz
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
