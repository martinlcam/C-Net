import { describe, expect, test } from "bun:test"
import type { ConsolePhase } from "./console-phase"
import {
  MUTE_KEY,
  mayPlay,
  readMuted,
  SOUND_VOLUME,
  SOUNDS,
  soundDelay,
  soundFile,
  soundFor,
  writeMuted,
} from "./console-sound"

const PHASES: ConsolePhase[] = [
  "unknown",
  "shelf",
  "flying",
  "aligning",
  "seating",
  "latching",
  "booting",
  "ready",
  "fault",
  "unlatching",
  "rejecting",
  "ejecting",
  "ejected",
  "leaving",
  "returning",
]

describe("soundFor", () => {
  test("a box going in slides, clicks home, and the machine says when it is ready", () => {
    expect(soundFor("flying", "aligning")).toBeNull()
    expect(soundFor("aligning", "seating")).toBe("insert")
    expect(soundFor("flying", "seating")).toBe("insert")
    expect(soundFor("seating", "latching")).toBe("latch")
    expect(soundFor("latching", "booting")).toBeNull()
    expect(soundFor("booting", "ready")).toBe("ready")
  })

  test("a box coming out makes the eject sound once, as it moves", () => {
    expect(soundFor("ready", "unlatching")).toBeNull()
    expect(soundFor("unlatching", "ejecting")).toBe("eject")
    expect(soundFor("fault", "ejecting")).toBe("eject")
    expect(soundFor("ejecting", "ejected")).toBeNull()
    expect(soundFor("ejected", "leaving")).toBeNull()
    expect(soundFor("leaving", "returning")).toBeNull()
    expect(soundFor("returning", "shelf")).toBeNull()
  })

  test("a refused start and a machine error share the refusal", () => {
    expect(soundFor("unlatching", "rejecting")).toBe("refused")
    expect(soundFor("booting", "fault")).toBe("refused")
    expect(soundFor("ready", "fault")).toBe("refused")
  })

  test("what the page finds on arriving makes no sound", () => {
    for (const to of PHASES) expect(soundFor("unknown", to)).toBeNull()
    expect(soundFor("shelf", "ready")).toBeNull()
    expect(soundFor("fault", "ready")).toBeNull()
  })

  test("staying in a phase makes no sound", () => {
    for (const phase of PHASES) expect(soundFor(phase, phase)).toBeNull()
  })

  test("reduced motion drops the slide, since nothing travels, and keeps the rest", () => {
    expect(soundFor("flying", "seating", true)).toBeNull()
    expect(soundFor("seating", "latching", true)).toBe("latch")
    expect(soundFor("booting", "ready", true)).toBe("ready")
    expect(soundFor("unlatching", "ejecting", true)).toBe("eject")
    expect(soundFor("booting", "fault", true)).toBe("refused")
  })

  test("only ever names a clip there is", () => {
    for (const from of PHASES) {
      for (const to of PHASES) {
        const sound = soundFor(from, to)
        if (sound !== null) expect(SOUNDS).toContain(sound)
      }
    }
  })
})

describe("soundDelay", () => {
  test("the slide waits for the middle of the slow push; the rest play at once", () => {
    expect(soundDelay("insert")).toBeGreaterThan(0)
    for (const sound of SOUNDS.filter((s) => s !== "insert")) expect(soundDelay(sound)).toBe(0)
  })

  test("reduced motion plays nothing late", () => {
    for (const sound of SOUNDS) expect(soundDelay(sound, true)).toBe(0)
  })
})

describe("mayPlay", () => {
  const open = { muted: false, unlocked: true, streaming: false }

  test("plays for someone who has clicked, with sound on, before the stream", () => {
    expect(mayPlay(open)).toBe(true)
  })

  test("never before the visitor's own click", () => {
    expect(mayPlay({ ...open, unlocked: false })).toBe(false)
  })

  test("never when muted", () => {
    expect(mayPlay({ ...open, muted: true })).toBe(false)
  })

  test("never over the game's stream", () => {
    expect(mayPlay({ ...open, streaming: true })).toBe(false)
  })
})

describe("the mute choice", () => {
  const store = () => {
    const kept = new Map<string, string>()
    return {
      kept,
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    }
  }

  test("sound is on until it is turned off", () => {
    expect(readMuted(store())).toBe(false)
    expect(readMuted(null)).toBe(false)
    expect(readMuted(undefined)).toBe(false)
  })

  test("is remembered both ways", () => {
    const s = store()
    writeMuted(s, true)
    expect(s.kept.get(MUTE_KEY)).toBe("1")
    expect(readMuted(s)).toBe(true)
    writeMuted(s, false)
    expect(readMuted(s)).toBe(false)
  })

  test("a browser that refuses storage neither throws nor mutes", () => {
    const refusing = {
      getItem: () => {
        throw new Error("denied")
      },
      setItem: () => {
        throw new Error("denied")
      },
    }
    expect(readMuted(refusing)).toBe(false)
    expect(() => writeMuted(refusing, true)).not.toThrow()
    expect(() => writeMuted(null, true)).not.toThrow()
  })
})

describe("the clips", () => {
  test("are served from the site's own public folder, as mp3", () => {
    for (const sound of SOUNDS) expect(soundFile(sound)).toBe(`/jackbox/sounds/${sound}.mp3`)
  })

  test("play at a modest volume", () => {
    expect(SOUND_VOLUME).toBeGreaterThan(0)
    expect(SOUND_VOLUME).toBeLessThanOrEqual(0.5)
  })
})
