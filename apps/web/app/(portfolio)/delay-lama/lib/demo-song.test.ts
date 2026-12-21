import { describe, expect, test } from "bun:test"
import { PUMP_FALL, PUMP_HOLD } from "@/lib/delay-lama/backing"
import { DEFAULT_PARAMS, P, PRESETS } from "@/lib/delay-lama/params"
import { renderExport, soundingMs } from "@/lib/delay-lama/render.test-util"
import { REVERB_OFF, type ReverbSettings } from "@/lib/delay-lama/reverb"
import {
  backingEvents,
  HIGH_NOTE,
  LOW_NOTE,
  normalizeSong,
  type Song,
  songEvents,
  stepSeconds,
  totalSteps,
} from "@/lib/delay-lama/song"
import { DEMO_PUMP, DEMO_REVERB, DEMO_SONG, isDemo, withDemoSound } from "./demo-song"

const SR = 48000

/* The demo as exported with its backing muted, so the monk can be measured on his own. */
const MONK_ONLY: Song = {
  ...DEMO_SONG,
  kick: DEMO_SONG.kick && { ...DEMO_SONG.kick, muted: true },
  bass: DEMO_SONG.bass && { ...DEMO_SONG.bass, muted: true },
}
/* dry unless a reverb is given: the note lengths are the voice's own, the room rings under them */
const renderDemo = (
  params: readonly number[],
  song: Song = MONK_ONLY,
  reverb: ReverbSettings = REVERB_OFF
) => renderExport(song, params, SR, reverb)

const SILENT = -50
const framesPerStep = stepSeconds(DEMO_SONG.bpm) * SR

/*
 * How long each of the demo's notes sounds on the record, in ms, from its onset until it falls
 * 10 dB under its body: the mean of two statements each of the call and the answer in the
 * official upload's intro (7.7 to 22.7 s), where the monk sings alone, band-passed 200 Hz to
 * 5 kHz, by the same measure soundingMs takes. Under the cut a quiet room tail rings on, about
 * 12 dB down, to -20 dB at 130 to 170 ms (600 to 700 ms after the held notes): the demo's reverb,
 * measured on its own below.
 */
const RECORD_MS = [
  280, 70, 72.5, 70, 71.5, 71, 70, 71, 74.5, 71, 78.5, 69.5, 553, 269, 73.5, 71, 70, 71, 71, 70.5,
  70, 69, 86.5, 80.5, 69.5, 502,
]

describe("the demo pattern", () => {
  test("fits the roll as it is: the roll's mending leaves it alone", () => {
    expect(normalizeSong(DEMO_SONG)).toEqual(DEMO_SONG)
    for (const n of DEMO_SONG.notes) {
      expect(n.note).toBeGreaterThanOrEqual(LOW_NOTE)
      expect(n.note).toBeLessThanOrEqual(HIGH_NOTE)
      expect(n.step + n.length).toBeLessThanOrEqual(totalSteps(DEMO_SONG))
    }
  })

  test("is E minor at 128 BPM over four bars, two phrases opening alike", () => {
    expect(DEMO_SONG.bpm).toBe(128)
    expect(DEMO_SONG.bars).toBe(4)
    const pcs = new Set(DEMO_SONG.notes.map((n) => n.note % 12))
    // E, F sharp, G, B and C: all in E natural minor
    expect([...pcs].every((pc) => [4, 6, 7, 9, 11, 0, 2].includes(pc))).toBe(true)
    const first = DEMO_SONG.notes.filter((n) => n.step < 14)
    const second = DEMO_SONG.notes.filter((n) => n.step >= 32 && n.step < 46)
    expect(second.map((n) => ({ ...n, step: n.step - 32 }))).toEqual(first)
  })

  test("keeps the hook's pitches and onsets", () => {
    expect(DEMO_SONG.notes.map((n) => n.note)).toEqual([
      52, 59, 64, 64, 64, 64, 64, 59, 60, 64, 64, 60, 59, 52, 59, 64, 64, 64, 64, 64, 59, 60, 59,
      55, 54, 52,
    ])
    expect(DEMO_SONG.notes.map((n) => n.step)).toEqual([
      0, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 32, 35, 36, 38, 40, 42, 44, 46, 48, 50, 52, 54,
      56,
    ])
  })

  test("each note sounds as long as on the record, rendered as exported", () => {
    const { l } = renderDemo(withDemoSound(DEFAULT_PARAMS))
    DEMO_SONG.notes.forEach((n, i) => {
      const ms = soundingMs(l, Math.round(n.step * framesPerStep), SR)
      // the record's notes vary from one statement to the next by up to 17 ms
      expect(Math.abs(ms - RECORD_MS[i])).toBeLessThanOrEqual(n.length > 1 ? 15 : 18)
    })
  })

  test("its short notes are cut at the record's 70 ms, its first and last held", () => {
    const { l } = renderDemo(withDemoSound(DEFAULT_PARAMS))
    const ms = DEMO_SONG.notes.map((n) => soundingMs(l, Math.round(n.step * framesPerStep), SR))
    const short = ms.filter((_, i) => DEMO_SONG.notes[i].length === 1).sort((a, b) => a - b)
    expect(Math.abs(short[short.length >> 1] - 71)).toBeLessThanOrEqual(3)
    const held = DEMO_SONG.notes.filter((n) => n.length > 1).map((n) => n.step)
    expect(held).toEqual([0, 24, 32, 56])
  })

  test("no note runs into the next: each is let go before the next begins", () => {
    const events = songEvents(DEMO_SONG, SR)
    DEMO_SONG.notes.forEach((n, i) => {
      const on = events.find(
        (e) => e.kind === "noteOn" && e.frame === Math.round(n.step * framesPerStep)
      )
      const off = events.find(
        (e) => e.kind === "noteOff" && e.note === n.note && on && e.frame > on.frame
      )
      expect(on).toBeDefined()
      expect(off).toBeDefined()
      const next = DEMO_SONG.notes[i + 1]?.step ?? totalSteps(DEMO_SONG)
      if (off) expect(off.frame).toBeLessThan(next * framesPerStep)
    })
  })

  test("its voice is dry: no delay and a fast release, over any preset", () => {
    for (const base of [DEFAULT_PARAMS, ...PRESETS.map((p) => p.values)]) {
      const sound = withDemoSound(base)
      expect(sound[P.Delay]).toBe(0)
      expect(sound[P.Release] * 5).toBeLessThanOrEqual(0.02)
    }
    expect(DEFAULT_PARAMS[P.Delay]).toBe(0.8)
  })

  test("dry, the monk falls silent between notes and right after the last", () => {
    const { dbfs, frames } = renderDemo(withDemoSound(DEFAULT_PARAMS))
    expect(dbfs(0, frames)).toBeGreaterThan(-12)
    const notes = DEMO_SONG.notes
    for (let i = 0; i < notes.length - 1; i++) {
      // the 20 ms just before the next note starts
      const next = notes[i + 1].step * framesPerStep
      expect(dbfs(next - 0.02 * SR, next)).toBeLessThan(SILENT)
    }
    const last = notes[notes.length - 1]
    const lastOff = (last.step + last.length * (last.gate ?? 1)) * framesPerStep
    expect(dbfs(lastOff + 0.05 * SR, frames)).toBeLessThan(SILENT)
  })

  test("has the record's kick on every beat and its bass on low E, falling at each phrase's end", () => {
    expect(DEMO_SONG.kick?.steps).toEqual([
      0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60,
    ])
    expect(DEMO_SONG.bass?.notes).toEqual([
      { step: 0, length: 30, note: 28 },
      { step: 30, length: 1, note: 27 },
      { step: 31, length: 1, note: 26 },
      { step: 32, length: 30, note: 28 },
      { step: 62, length: 1, note: 27 },
      { step: 63, length: 1, note: 26 },
    ])
    const kicks = backingEvents(DEMO_SONG, SR).filter((e) => e.kind === "kick")
    expect(kicks.map((e) => e.frame)).toEqual(
      (DEMO_SONG.kick?.steps ?? []).map((s) => Math.round(s * framesPerStep))
    )
  })

  test("its backing sits under the monk and adds the low end on every beat", () => {
    const sound = withDemoSound(DEFAULT_PARAMS)
    const full = renderDemo(sound, DEMO_SONG)
    const monk = renderDemo(sound)
    const loudest = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    const backingOnly = full.l.map((v, i) => v - monk.l[i])
    expect(loudest(backingOnly)).toBeLessThan(loudest(monk.l))
    expect(loudest(backingOnly)).toBeGreaterThan(loudest(monk.l) * 0.3)
  })

  test("with the default delay it would ring between notes: what the dry sound removes", () => {
    const { dbfs } = renderDemo(DEFAULT_PARAMS)
    const next = DEMO_SONG.notes[1].step * framesPerStep
    expect(dbfs(next - 0.02 * SR, next)).toBeGreaterThan(-40)
  })

  test("is known as the demo only until it is changed", () => {
    expect(isDemo(DEMO_SONG)).toBe(true)
    expect(isDemo({ ...DEMO_SONG, bpm: 120 })).toBe(false)
    expect(isDemo({ ...DEMO_SONG, notes: DEMO_SONG.notes.slice(1) })).toBe(false)
    expect(isDemo({ ...DEMO_SONG, notes: [] })).toBe(false)
    expect(isDemo({ ...DEMO_SONG, gate: undefined })).toBe(false)
    expect(isDemo({ ...DEMO_SONG, kick: undefined })).toBe(false)
    expect(isDemo({ ...DEMO_SONG, bass: undefined })).toBe(false)
    expect(
      isDemo({ ...DEMO_SONG, notes: DEMO_SONG.notes.map((n) => ({ ...n, gate: undefined })) })
    ).toBe(false)
    expect(isDemo(JSON.parse(JSON.stringify(DEMO_SONG)))).toBe(true)
    // its reverb is its sound, not its notes
    expect(isDemo({ ...DEMO_SONG, reverb: undefined })).toBe(true)
    expect(isDemo({ ...DEMO_SONG, bass: DEMO_SONG.bass && { ...DEMO_SONG.bass, pump: 0.3 } })).toBe(
      false
    )
  })

  /*
   * The record's tail after a held note's hard cut, from the intro, against the note's body:
   * about 10 dB down 10 ms on, 20 dB by 100 ms, and some 20 dB down still at 200 ms, falling about
   * 23 dB a second from there. The demo's reverb was fitted to these by rendering and measuring
   * the demo the same way; these bounds allow the 3 to 4 dB the record varies by.
   */
  test("with its reverb, a tail rings after the last note as on the record, then dies", () => {
    const { l, r, frames, dbfs } = renderDemo(withDemoSound(DEFAULT_PARAMS), MONK_ONLY, DEMO_REVERB)
    const mono = l.map((v, i) => (v + r[i]) / 2)
    const level = (at: number) => {
      const w = Math.round(0.005 * SR)
      let s = 0
      for (let k = Math.round(at); k < at + w; k++) s += mono[k] ** 2
      return 10 * Math.log10(s / w + 1e-20)
    }
    const last = DEMO_SONG.notes[DEMO_SONG.notes.length - 1]
    const on = last.step * framesPerStep
    const body: number[] = []
    for (let t = 0.1; t < 0.4; t += 0.005) body.push(level(on + t * SR))
    body.sort((a, b) => a - b)
    const note = body[body.length >> 1]
    // the cut: where the level first stays 8 dB under the body for 40 ms
    let cut = on + 0.3 * SR
    while ([0, 1, 2, 3, 4, 5, 6, 7].some((k) => level(cut + k * 0.005 * SR) >= note - 8))
      cut += 0.005 * SR
    const tailAt = (ms: number) => level(cut + (ms / 1000) * SR) - note
    expect(tailAt(10)).toBeGreaterThan(-14)
    expect(tailAt(10)).toBeLessThan(-6)
    expect(tailAt(100)).toBeGreaterThan(-24)
    expect(tailAt(100)).toBeLessThan(-15)
    expect(tailAt(200)).toBeGreaterThan(-25)
    expect(tailAt(200)).toBeLessThan(-15)
    // it is quiet again before the export's 4 s tail is out
    expect(dbfs(frames - 0.5 * SR, frames)).toBeLessThan(SILENT)
  })

  test("its reverb is the fitted one, and it carries it as a song", () => {
    expect(DEMO_SONG.reverb).toEqual(DEMO_REVERB)
    expect(DEMO_REVERB).toEqual({ amount: 0.45, decay: 3.5, tone: 1 })
    expect(normalizeSong(DEMO_SONG).reverb).toEqual(DEMO_REVERB)
  })

  /*
   * The record's bass pumps under each kick: measured on its 82 Hz harmonic over 64 beats of the
   * drop it starts down about 45 ms before the kick, sits about 22 dB under its full level to
   * 110 ms after it and is back by 185 ms. Heard on its own, with the kick muted (the pump is
   * keyed by the kick's steps, heard or not), the demo's bass does the same on every kick.
   */
  test("its bass dips about 22 dB at every kick and is back to full between", () => {
    expect(DEMO_SONG.bass?.pump).toBe(DEMO_PUMP)
    const bassOnly: Song = {
      ...DEMO_SONG,
      notes: [],
      kick: DEMO_SONG.kick && { ...DEMO_SONG.kick, muted: true },
    }
    const { l } = renderExport(bassOnly, withDemoSound(DEFAULT_PARAMS), SR)
    const rms = (a: number, b: number) => {
      let s = 0
      for (let i = Math.round(a); i < Math.round(b); i++) s += l[i] ** 2
      return 10 * Math.log10(s / (b - a) + 1e-20)
    }
    for (const step of DEMO_SONG.kick?.steps ?? []) {
      // the first kick starts the bass: there is nothing before it to duck
      const at = step * framesPerStep
      const down = rms(at + 0.03 * SR, at + PUMP_HOLD * SR)
      const full = rms(at + 0.25 * SR, at + 0.4 * SR)
      expect(down - full).toBeLessThan(-19)
      expect(down - full).toBeGreaterThan(-25)
      if (step > 0) {
        const before = rms(at - (PUMP_FALL + 0.06) * SR, at - (PUMP_FALL + 0.01) * SR)
        expect(Math.abs(before - full)).toBeLessThan(3)
      }
    }
  })
})
