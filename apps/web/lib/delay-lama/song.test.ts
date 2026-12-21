import { describe, expect, test } from "bun:test"
import { P } from "./params"
import { renderExport } from "./render.test-util"
import {
  BASS_HIGH,
  BASS_LOW,
  type BassLane,
  backingEvents,
  DEFAULT_SONG,
  type KickLane,
  normalizeSong,
  noteName,
  parseSession,
  type Song,
  serializeSession,
  songEvents,
  songFrames,
  stepSeconds,
  vowelName,
} from "./song"

const song = (notes: Song["notes"], bpm = 120, bars = 1): Song => ({ bpm, bars, notes })

describe("normalizeSong", () => {
  test("clamps tempo and bars, drops notes outside the roll and cuts those that overrun", () => {
    const s = normalizeSong({
      bpm: 999,
      bars: 9,
      notes: [
        { step: 60, length: 8, note: 60, vowel: 2 },
        { step: 2, length: 0, note: 50, vowel: -1 },
        { step: 70, length: 1, note: 60, vowel: 0.5 },
        { step: 0, length: 1, note: 30, vowel: 0.5 },
      ],
    })
    expect(s.bpm).toBe(240)
    expect(s.bars).toBe(4)
    expect(s.notes).toEqual([
      { step: 2, length: 1, note: 50, vowel: 0 },
      { step: 60, length: 4, note: 60, vowel: 1 },
    ])
  })

  test("leaves the default song as it is", () => {
    expect(normalizeSong(DEFAULT_SONG)).toEqual(DEFAULT_SONG)
  })
})

describe("sessions", () => {
  test("round-trip through text", () => {
    const params = [0.1, 0.2, 0.3]
    const back = parseSession(serializeSession(DEFAULT_SONG, params))
    expect(back).toEqual({ version: 1, song: DEFAULT_SONG, params })
  })

  test("refuse what is not a session and mend bad notes", () => {
    expect(parseSession(null)).toBeNull()
    expect(parseSession("not json")).toBeNull()
    expect(parseSession("[]")).toBeNull()
    expect(parseSession(JSON.stringify({ version: 2, song: DEFAULT_SONG }))).toBeNull()
    const mended = parseSession(
      JSON.stringify({
        version: 1,
        song: { bpm: 100, bars: 1, notes: [{ step: 0, length: 2, note: 60, vowel: 0.5 }, 7] },
        params: [0.5, "x", 1],
      })
    )
    expect(mended?.song.notes).toEqual([{ step: 0, length: 2, note: 60, vowel: 0.5 }])
    expect(mended?.params).toEqual([0.5, 1])
  })
})

describe("the kick and bass lanes", () => {
  const kick: KickLane = { steps: [0, 4, 8, 12, 16, 20, 24, 28], level: 0.8 }
  const bass: BassLane = { notes: [{ step: 0, length: 6, note: 28 }], level: 0.6, muted: true }
  const withLanes: Song = {
    bpm: 128,
    bars: 2,
    notes: [{ step: 0, length: 2, note: 60, vowel: 0.5, gate: 0.6 }],
    gate: 0.5,
    kick,
    bass,
  }

  test("round-trip through a saved session with the notes' own gates", () => {
    const back = parseSession(serializeSession(withLanes, [0.5]))
    expect(back?.song).toEqual(withLanes)
  })

  test("a song saved before the lanes loads as it was, with no backing and the same events", () => {
    // what the page saved before the lanes: no kick, no bass, no note gates
    const old = {
      version: 1,
      song: {
        bpm: 128,
        bars: 1,
        gate: 0.5,
        notes: [{ step: 0, length: 1, note: 52, vowel: 0.25 }],
      },
      params: [0.5],
    }
    const back = parseSession(JSON.stringify(old))
    expect(back?.song).toEqual(old.song)
    expect(back?.song.kick).toBeUndefined()
    expect(back?.song.bass).toBeUndefined()
    expect(back?.song.reverb).toBeUndefined()
    if (!back) return
    expect(backingEvents(back.song, 48000)).toEqual([])
    expect(songEvents(back.song, 48000)).toEqual(songEvents(old.song, 48000))
    // and it renders the same, sample for sample, as it would with no backing at all
    const a = renderExport(back.song, [])
    const b = renderExport({ ...back.song, kick: { steps: [], level: 1 } }, [])
    expect(a.l).toEqual(b.l)
  })

  test("round-trip with a pump and a reverb, and mend them", () => {
    const full: Song = {
      ...withLanes,
      bass: { ...bass, pump: 0.92 },
      reverb: { amount: 0.45, decay: 3.5, tone: 1 },
    }
    expect(parseSession(serializeSession(full, [0.5]))?.song).toEqual(full)
    const bad = {
      ...full,
      bass: { ...bass, pump: 7 },
      reverb: { amount: -1, decay: "long", tone: 2 },
    } as unknown as Song
    const mended = normalizeSong(bad)
    expect(mended.bass?.pump).toBe(1)
    expect(mended.reverb).toEqual({ amount: 0, decay: 1.5, tone: 1 })
    // a pump of 0 is no pump: the song stays as one saved without it
    const none = normalizeSong({ ...withLanes, bass: { ...bass, pump: 0 } })
    expect(none).toEqual(normalizeSong(withLanes))
  })

  test("are mended: kicks inside the song, once each; bass in range, one voice", () => {
    const s = normalizeSong({
      bpm: 120,
      bars: 1,
      notes: [],
      kick: { steps: [4, 0, 4, 99, -1, 2.4], level: 3 },
      bass: {
        notes: [
          { step: 4, length: 8, note: 30 },
          { step: 0, length: 8, note: 28 },
          { step: 6, length: 1, note: 99 },
          { step: 12, length: 9, note: BASS_LOW },
        ],
        level: Number.NaN,
      },
    })
    expect(s.kick).toEqual({ steps: [0, 2, 4], level: 1 })
    expect(s.bass?.notes).toEqual([
      { step: 0, length: 4, note: 28 },
      { step: 4, length: 8, note: 30 },
      { step: 12, length: 4, note: BASS_LOW },
    ])
    expect(s.bass?.level).toBe(0.7)
    expect(BASS_HIGH).toBeGreaterThan(BASS_LOW)
  })

  test("kick and bass events fall on the song's 16ths, as the monk's do", () => {
    const sr = 48000
    const fps = stepSeconds(128) * sr
    const ev = backingEvents({ ...withLanes, bass: { ...bass, muted: false } }, sr, 500)
    expect(ev.filter((e) => e.kind === "kick").map((e) => e.frame)).toEqual(
      kick.steps.map((s) => 500 + Math.round(s * fps))
    )
    expect(ev.filter((e) => e.kind !== "kick")).toEqual([
      { kind: "bassOn", frame: 500, note: 28, level: 0.6 },
      { kind: "bassOff", frame: 500 + Math.round(6 * fps) },
    ])
    const monkOn = songEvents(withLanes, sr, 500).find((e) => e.kind === "noteOn")
    expect(monkOn?.frame).toBe(ev[0].frame)
  })

  test("a muted lane sends nothing; a bass note running into the next is not let go", () => {
    expect(backingEvents(withLanes, 48000).some((e) => e.kind !== "kick")).toBe(false)
    expect(backingEvents({ ...withLanes, kick: { ...kick, muted: true } }, 48000).length).toBe(0)
    const legato = backingEvents(
      {
        ...withLanes,
        kick: undefined,
        bass: {
          notes: [
            { step: 0, length: 2, note: 28 },
            { step: 2, length: 2, note: 26 },
          ],
          level: 1,
        },
      },
      48000
    )
    expect(legato.map((e) => e.kind)).toEqual(["bassOn", "bassOn", "bassOff"])
  })

  test("a note's own gate lets it go early, over the song's", () => {
    const fps = stepSeconds(128) * 48000
    const ev = songEvents(withLanes, 48000)
    expect(ev.find((e) => e.kind === "noteOff")?.frame).toBe(Math.round(2 * 0.6 * fps))
  })
})

describe("songEvents", () => {
  const sr = 48000
  const frames = stepSeconds(120) * sr // 6000 at 120 bpm

  test("sets each note's vowel before it plays, at its own frame", () => {
    const ev = songEvents(song([{ step: 1, length: 2, note: 60, vowel: 0.25 }]), sr, 1000)
    expect(ev).toEqual([
      { kind: "param", frame: 1000 + frames, id: P.Vowel, value: 0.25 },
      { kind: "noteOn", frame: 1000 + frames, note: 60, velocity: 1 },
      { kind: "noteOff", frame: 1000 + 3 * frames, note: 60 },
    ])
  })

  test("a new pitch starts before the last one ends, so the monk slides legato", () => {
    const ev = songEvents(
      song([
        { step: 0, length: 2, note: 60, vowel: 0.5 },
        { step: 2, length: 2, note: 62, vowel: 0.5 },
      ]),
      sr
    )
    const at = ev.filter((e) => e.frame === 2 * frames).map((e) => e.kind)
    expect(at).toEqual(["param", "noteOn", "noteOff"])
  })

  test("the same pitch again is let go first, so it sounds anew", () => {
    const ev = songEvents(
      song([
        { step: 0, length: 2, note: 60, vowel: 0.5 },
        { step: 2, length: 2, note: 60, vowel: 0.5 },
      ]),
      sr
    )
    const at = ev.filter((e) => e.frame === 2 * frames).map((e) => e.kind)
    expect(at).toEqual(["param", "noteOff", "noteOn"])
  })

  test("one pass lasts the song's bars", () => {
    expect(songFrames(song([], 120, 2), sr)).toBe(32 * frames)
  })
})

test("note and vowel names", () => {
  expect(noteName(60)).toBe("C4")
  expect(noteName(57)).toBe("A3")
  expect(noteName(73)).toBe("C#5")
  expect([0, 0.25, 0.5, 0.75, 1, 1.5].map(vowelName)).toEqual(["u", "o", "a", "e", "i", "i"])
})
