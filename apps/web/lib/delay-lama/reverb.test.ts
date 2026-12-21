import { describe, expect, test } from "bun:test"
import { BackingSynth } from "./backing"
import { LamaChain } from "./chain"
import { DEFAULT_PARAMS, P } from "./params"
import { MonkProcessor } from "./processor"
import { normalizeReverb, REVERB_OFF, Reverb } from "./reverb"
import { DEFAULT_SONG, songEvents, songFrames } from "./song"

const SR = 48000

/** A 20 ms burst of noise through the reverb alone: what it adds, left and right. */
function burst(settings: { amount: number; decay: number; tone: number }, seconds: number) {
  const rev = new Reverb(SR)
  rev.set(settings)
  const n = Math.round(seconds * SR)
  const l = new Float32Array(n)
  const r = new Float32Array(n)
  let seed = 1
  const dry = Math.round(0.02 * SR)
  for (let i = 0; i < dry; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0
    l[i] = r[i] = (seed / 0xffffffff) * 2 - 1
  }
  for (let i = 0; i < n; i += 128) rev.process(l, r, Math.min(128, n - i), i)
  // the wet signal alone: the burst taken back out
  const wetL = l.slice()
  const wetR = r.slice()
  let s = 1
  for (let i = 0; i < dry; i++) {
    s = (s * 1103515245 + 12345) >>> 0
    const x = Math.fround((s / 0xffffffff) * 2 - 1)
    wetL[i] -= x
    wetR[i] -= x
  }
  return { l: wetL, r: wetR }
}

/*
 * The decay time a tail shows: Schroeder's backward integral of its energy, the slope fitted from
 * 5 to 25 dB down, as RT60 is measured from a room's T20.
 */
function rt60(x: Float32Array, from: number) {
  const e = new Float64Array(x.length - from)
  let sum = 0
  for (let i = x.length - 1; i >= from; i--) {
    sum += x[i] * x[i]
    e[i - from] = sum
  }
  const db = (i: number) => 10 * Math.log10(e[i] / e[0])
  let a = 0
  while (db(a) > -5) a++
  let b = a
  while (db(b) > -25) b++
  return (60 * (b - a)) / 20 / SR
}

describe("the reverb", () => {
  for (const decay of [1, 2, 3.5]) {
    test(`a tail set to ${decay} s falls 60 dB in about that`, () => {
      const { l } = burst({ amount: 1, decay, tone: 1 }, decay * 1.6 + 0.5)
      // from 150 ms on, after the early reflections, the combs' tail alone
      const t = rt60(l, Math.round(0.15 * SR))
      expect(t).toBeGreaterThan(decay * 0.8)
      expect(t).toBeLessThan(decay * 1.15)
    })
  }

  test("a darker tone damps the tail's highs sooner", () => {
    const hi = (x: Float32Array, a: number, b: number) => {
      let s = 0
      for (let i = a + 1; i < b; i++) s += (x[i] - x[i - 1]) ** 2
      return s
    }
    const all = (x: Float32Array, a: number, b: number) => {
      let s = 0
      for (let i = a; i < b; i++) s += x[i] ** 2
      return s
    }
    const ratio = (tone: number) => {
      const { l } = burst({ amount: 1, decay: 2, tone }, 1)
      const a = Math.round(0.3 * SR)
      return hi(l, a, SR) / all(l, a, SR)
    }
    expect(ratio(0)).toBeLessThan(ratio(1) * 0.5)
  })

  test("its two sides are wide: they barely correlate", () => {
    const { l, r } = burst({ amount: 1, decay: 2, tone: 1 }, 1)
    let lr = 0
    let ll = 0
    let rr = 0
    for (let i = Math.round(0.1 * SR); i < SR; i++) {
      lr += l[i] * r[i]
      ll += l[i] * l[i]
      rr += r[i] * r[i]
    }
    expect(Math.abs(lr / Math.sqrt(ll * rr))).toBeLessThan(0.3)
  })

  test("settings are mended to their ranges", () => {
    expect(normalizeReverb({ amount: 2, decay: 99, tone: -1 })).toEqual({
      amount: 1,
      decay: 6,
      tone: 0,
    })
    expect(normalizeReverb({ amount: Number.NaN })).toEqual(REVERB_OFF)
  })
})

/* the monk dry and short, so what rings after his last note is the reverb's */
const DRY = DEFAULT_PARAMS.slice()
DRY[P.Delay] = 0
DRY[P.Release] = 0.003

describe("the chain with the reverb off", () => {
  /** The default song through the monk and backing alone, as the worklet ran before the reverb. */
  function dryChain() {
    const monk = new MonkProcessor(SR, DRY)
    for (const ev of songEvents(DEFAULT_SONG, SR)) monk.schedule(ev)
    const backing = new BackingSynth(SR)
    const n = songFrames(DEFAULT_SONG, SR) + SR
    const l = new Float32Array(n)
    const r = new Float32Array(n)
    for (let i = 0; i < n; i += 128) {
      const k = Math.min(128, n - i)
      monk.process(l.subarray(i, i + k), r.subarray(i, i + k), k, i)
      backing.process(l.subarray(i, i + k), r.subarray(i, i + k), k, i)
    }
    return { l, r }
  }

  function chained(settings?: { amount: number; decay: number; tone: number }) {
    const chain = new LamaChain(SR, DRY, settings)
    chain.schedule(songEvents(DEFAULT_SONG, SR))
    const n = songFrames(DEFAULT_SONG, SR) + SR
    const l = new Float32Array(n)
    const r = new Float32Array(n)
    for (let i = 0; i < n; i += 128) {
      const k = Math.min(128, n - i)
      chain.process(l.subarray(i, i + k), r.subarray(i, i + k), k, i)
    }
    return { l, r }
  }

  test("renders the same, sample for sample, as before it had one", () => {
    const a = dryChain()
    for (const b of [chained(), chained(REVERB_OFF), chained({ ...REVERB_OFF, decay: 5 })]) {
      expect(b.l).toEqual(a.l)
      expect(b.r).toEqual(a.r)
    }
  })

  test("turned up, it adds a tail after the song's last note", () => {
    const a = dryChain()
    const b = chained({ amount: 0.5, decay: 2, tone: 0.8 })
    const end = songFrames(DEFAULT_SONG, SR) + Math.round(0.3 * SR)
    const level = (x: Float32Array) => {
      let m = 0
      for (let i = end; i < end + 0.1 * SR; i++) m = Math.max(m, Math.abs(x[i]))
      return m
    }
    expect(level(b.l)).toBeGreaterThan(level(a.l) * 10 + 1e-3)
  })

  test("the reverb gives the same samples in any block size, so live and export agree", () => {
    const render = (block: number) => {
      const rev = new Reverb(SR)
      rev.set({ amount: 0.5, decay: 2, tone: 0.5 })
      const n = SR
      const l = new Float32Array(n)
      const r = new Float32Array(n)
      for (let i = 0; i < 2400; i++) l[i] = r[i] = Math.sin(i / 7)
      for (let i = 0; i < n; i += block) rev.process(l, r, Math.min(block, n - i), i)
      return [l, r]
    }
    expect(render(128)).toEqual(render(37))
  })
})
