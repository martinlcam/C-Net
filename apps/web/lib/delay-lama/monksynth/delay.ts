/*
 * The stereo feedback delay: a TypeScript port of MonkSynth's dsp/delay.c
 * (https://github.com/JonET/monksynth, MIT, Copyright (c) 2026 Jonathan Taylor; see LICENSE).
 *
 * Two lines at different tap times give a wide image, each feeding back into itself. The mix
 * sets how much enters the lines; the output is always dry plus wet. The rate scales both taps:
 * 0.5 is the original timing, 0 a slapback, 1 a long echo.
 */

import { clampf, sanitizeSampleRate } from "./voice"

/** round to float, as the C's float arithmetic does (see voice.ts) */
const f = Math.fround

/** ~2 s at 48 kHz */
export const DELAY_LINE_SIZE = 96000
/** base taps in samples at 44.1 kHz (~310 ms left, ~398 ms right) */
export const DELAY_TIME_L_44100 = 13653
export const DELAY_TIME_R_44100 = 17570

export class MonkDelay {
  bufferL = new Float32Array(DELAY_LINE_SIZE)
  bufferR = new Float32Array(DELAY_LINE_SIZE)
  writePos = 0
  targetDelayL = 0
  targetDelayR = 0
  currentDelayL = 0
  currentDelayR = 0
  smoothCoeff = 0
  sampleRate = 44100
  rate = 0.5
  feedback = 0.5
  mix = 0.5

  constructor(sampleRate: number) {
    this.setSampleRate(sampleRate)
  }

  /** Target taps in samples; the read heads glide to them over ~50 ms. */
  recalcTaps(): void {
    const scale = f(this.sampleRate / 44100)
    const rateScale = f(f(0.1) + f(this.rate * f(1.9)))
    let l = f(f(DELAY_TIME_L_44100 * scale) * rateScale)
    let r = f(f(DELAY_TIME_R_44100 * scale) * rateScale)
    if (l >= DELAY_LINE_SIZE) l = DELAY_LINE_SIZE - 1
    if (r >= DELAY_LINE_SIZE) r = DELAY_LINE_SIZE - 1
    this.targetDelayL = l
    this.targetDelayR = r
  }

  setSampleRate(sampleRate: number): void {
    const sr = f(sanitizeSampleRate(sampleRate))
    this.sampleRate = sr
    this.smoothCoeff = f(1 / f(f(0.05) * sr))
    this.bufferL.fill(0)
    this.bufferR.fill(0)
    this.writePos = 0
    this.recalcTaps()
    this.currentDelayL = this.targetDelayL
    this.currentDelayR = this.targetDelayR
  }

  setMix(mix: number): void {
    this.mix = clampf(f(mix), 0, 1)
  }

  setRate(rate: number): void {
    this.rate = clampf(f(rate), 0, 1)
    this.recalcTaps()
  }

  reset(): void {
    this.bufferL.fill(0)
    this.bufferR.fill(0)
  }

  process(
    monoIn: Float32Array,
    outL: Float32Array,
    outR: Float32Array,
    n: number,
    outOffset = 0
  ): void {
    const coeff = this.smoothCoeff
    const size = DELAY_LINE_SIZE
    const bl = this.bufferL
    const br = this.bufferR
    for (let i = 0; i < n; i++) {
      const input = monoIn[i]
      this.currentDelayL = f(
        this.currentDelayL + f(coeff * f(this.targetDelayL - this.currentDelayL))
      )
      this.currentDelayR = f(
        this.currentDelayR + f(coeff * f(this.targetDelayR - this.currentDelayR))
      )

      // split into whole and fraction before wrapping, as the C does
      const rdL = f(this.writePos - this.currentDelayL)
      let idxL = Math.floor(rdL)
      const fracL = f(rdL - idxL)
      idxL = ((idxL % size) + size) % size
      const tapL = f(f(bl[idxL] * f(1 - fracL)) + f(bl[(idxL + 1) % size] * fracL))

      const rdR = f(this.writePos - this.currentDelayR)
      let idxR = Math.floor(rdR)
      const fracR = f(rdR - idxR)
      idxR = ((idxR % size) + size) % size
      const tapR = f(f(br[idxR] * f(1 - fracR)) + f(br[(idxR + 1) % size] * fracR))

      bl[this.writePos] = f(f(tapL * this.feedback) + input) * this.mix
      br[this.writePos] = f(f(tapR * this.feedback) + input) * this.mix

      outL[outOffset + i] = input + tapL
      outR[outOffset + i] = input + tapR

      this.writePos = (this.writePos + 1) % size
    }
  }
}
