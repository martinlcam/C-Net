/*
 * Port of MonkSynth's dsp/delay.c (MIT, Copyright (c) 2026 Jonathan Taylor). See ../../LICENSE.
 *
 * Stereo delay: two independent lines at different tap times, each feeding back into itself.
 * Output is always dry + wet. `rate` scales both taps (0.5 = original timing).
 */
import { clampf, sanitizeSampleRate } from "./tables"

export const DELAY_LINE_SIZE = 96000
// Base delay times in samples at 44.1 kHz (~310 ms left, ~398 ms right)
const DELAY_TIME_L_44100 = 13653
const DELAY_TIME_R_44100 = 17570

export class MonkDelay {
  bufL = new Float32Array(DELAY_LINE_SIZE)
  bufR = new Float32Array(DELAY_LINE_SIZE)
  writePos = 0
  targetL = 0
  targetR = 0
  currentL = 0
  currentR = 0
  smoothCoeff = 0
  sampleRate: number
  rate = 0.5
  feedback = 0.5
  mix = 0.5

  constructor(sampleRate: number) {
    this.sampleRate = sanitizeSampleRate(sampleRate)
    this.smoothCoeff = 1 / (0.05 * this.sampleRate) // ~50 ms smoothing
    this.recalcTaps()
    this.currentL = this.targetL
    this.currentR = this.targetR
  }

  private recalcTaps() {
    const scale = this.sampleRate / 44100
    const rateScale = 0.1 + this.rate * 1.9
    this.targetL = Math.min(DELAY_TIME_L_44100 * scale * rateScale, DELAY_LINE_SIZE - 1)
    this.targetR = Math.min(DELAY_TIME_R_44100 * scale * rateScale, DELAY_LINE_SIZE - 1)
  }

  setMix(mix: number) {
    this.mix = clampf(mix, 0, 1)
  }

  setRate(rate: number) {
    this.rate = clampf(rate, 0, 1)
    this.recalcTaps()
  }

  reset() {
    this.bufL.fill(0)
    this.bufR.fill(0)
  }

  process(input: Float32Array, outL: Float32Array, outR: Float32Array, n: number) {
    const coeff = this.smoothCoeff
    const size = DELAY_LINE_SIZE
    for (let i = 0; i < n; i++) {
      const x = input[i]
      this.currentL += coeff * (this.targetL - this.currentL)
      this.currentR += coeff * (this.targetR - this.currentR)

      const rdL = this.writePos - this.currentL
      let idxL = Math.floor(rdL)
      const fracL = rdL - idxL
      idxL = ((idxL % size) + size) % size
      const tapL = this.bufL[idxL] * (1 - fracL) + this.bufL[(idxL + 1) % size] * fracL

      const rdR = this.writePos - this.currentR
      let idxR = Math.floor(rdR)
      const fracR = rdR - idxR
      idxR = ((idxR % size) + size) % size
      const tapR = this.bufR[idxR] * (1 - fracR) + this.bufR[(idxR + 1) % size] * fracR

      this.bufL[this.writePos] = (tapL * this.feedback + x) * this.mix
      this.bufR[this.writePos] = (tapR * this.feedback + x) * this.mix

      outL[i] = x + tapL
      outR[i] = x + tapR
      this.writePos = (this.writePos + 1) % size
    }
  }
}
