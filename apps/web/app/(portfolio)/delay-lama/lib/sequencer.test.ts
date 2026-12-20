import { describe, expect, it } from "bun:test"
import { keyToNote } from "./keys"
import { midiToEvent } from "./midi"
import { framePosition, idleTick, initialIdle, vowelFrame } from "./monk-anim"
import { type Pattern, parsePattern, passEvents, placeNote, stepSeconds } from "./sequencer"
import { parseThemeInfo, safeUrl } from "./theme"

const note = (step: number, length: number, pitch = 48, vowel = 0.5) => ({
  step,
  length,
  pitch,
  vowel,
})

describe("sequencer", () => {
  it("keeps the line monophonic", () => {
    const notes = placeNote([note(0, 4), note(6, 2)], note(2, 6))
    expect(notes).toEqual([note(0, 2), note(2, 6)])
  })

  it("schedules a vowel, a note on and a note off per note, in time", () => {
    const p: Pattern = {
      bars: 1,
      tempo: 120,
      loop: false,
      notes: [note(0, 2, 50, 0.3), note(2, 2, 52)],
    }
    const ev = passEvents(p, 10)
    const d = stepSeconds(120)
    expect(ev[0]).toEqual({ time: 10, event: { type: "param", id: "vowel", value: 0.3 } })
    expect(ev[1].event).toEqual({ type: "noteOn", note: 50 })
    // the second note's on precedes the first note's off at the shared time
    const shared = ev.filter((e) => Math.abs(e.time - (10 + 2 * d)) < 1e-9).map((e) => e.event.type)
    expect(shared).toEqual(["param", "noteOn", "noteOff"])
  })

  it("starts a sounding note at the resume point", () => {
    const p: Pattern = { bars: 1, tempo: 120, loop: false, notes: [note(0, 8), note(8, 2)] }
    const d = stepSeconds(120)
    const ev = passEvents(p, 0, 4 * d)
    expect(ev[1]).toEqual({ time: 4 * d, event: { type: "noteOn", note: 48 } })
  })

  it("reads saved data defensively", () => {
    expect(parsePattern(null)).toBeNull()
    const p = parsePattern({
      bars: 99,
      tempo: 5,
      notes: [{ step: 3, length: 999, pitch: 1, vowel: 7 }, "x"],
    })
    expect(p?.bars).toBe(4)
    expect(p?.tempo).toBe(40)
    expect(p?.notes).toEqual([note(3, 61, 48, 1)])
  })
})

describe("monk animation", () => {
  it("holds frame 5, blinks twice, then shuffles", () => {
    let s = initialIdle()
    const frames: number[] = []
    for (let i = 0; i < 50; i++) {
      s = idleTick(s)
      frames.push(s.frame)
    }
    expect(frames[0]).toBe(5)
    expect(frames[14]).toBe(2) // tick 15 is inside the first blink
    expect(frames[16]).toBe(5)
    expect(s.phase).toBe("shuffle")
  })

  it("maps the vowel to frames 6-29 and frames to the sheet", () => {
    expect(vowelFrame(0)).toBe(6)
    expect(vowelFrame(1)).toBe(29)
    expect(vowelFrame(5)).toBe(29)
    expect(framePosition(0)).toEqual({ column: 0, row: 0 })
    expect(framePosition(17)).toEqual({ column: 2, row: 5 })
    expect(framePosition(99)).toEqual({ column: 4, row: 5 })
  })
})

describe("input", () => {
  it("maps MIDI messages", () => {
    expect(midiToEvent([0x90, 60, 100])).toEqual({ type: "noteOn", note: 60, velocity: 100 / 127 })
    expect(midiToEvent([0x90, 60, 0])).toEqual({ type: "noteOff", note: 60 })
    expect(midiToEvent([0x80, 60, 0])).toEqual({ type: "noteOff", note: 60 })
    expect(midiToEvent([0xe0, 0, 64])).toEqual({ type: "wheel", value: 8192 / 16383 })
    expect(midiToEvent([0xb0, 1, 127])).toEqual({ type: "cc", cc: 1, value: 127 })
    for (const cc of [5, 7, 12, 13]) expect(midiToEvent([0xb3, cc, 1])?.type).toBe("cc")
    expect(midiToEvent([0xb0, 64, 127])).toBeNull()
  })

  it("maps computer keys to notes", () => {
    expect(keyToNote("KeyA")).toBe(48)
    expect(keyToNote("KeyK", 1)).toBe(72)
    expect(keyToNote("Space")).toBeUndefined()
  })
})

describe("theme.json", () => {
  it("needs only a name and ignores non-strings", () => {
    expect(parseThemeInfo({ author: 3 }, "x")).toMatchObject({ name: "x", author: undefined })
    expect(safeUrl("javascript:alert(1)")).toBeUndefined()
    expect(safeUrl("https://example.com")).toBe("https://example.com")
  })
})
