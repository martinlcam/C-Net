import { describe, expect, test } from "bun:test"
import { P } from "./params"
import {
  DEFAULT_SONG,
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
