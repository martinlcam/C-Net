import { describe, expect, test } from "bun:test"
import {
  beatWait,
  type ConsoleEvent,
  type ConsoleModel,
  type ConsolePhase,
  consoleReducer,
  INITIAL_CONSOLE,
  INSERT_MS,
  INSERT_TOTAL_MS,
  stageState,
} from "./console-phase"
import { type Sound, soundDelay, soundFor } from "./console-sound"

/*
 * The insert against the clock: the page's beat timers (use-console.ts) and clip timers
 * (use-console-sound.ts), replayed over a machine that answers at set times. The start call
 * goes out at 0, in the click, so its answer comes long before the box is in.
 */

type At = { at: number; event: ConsoleEvent }
type Seen = { at: number; phase: ConsolePhase }

const sync = (more: Partial<Extract<ConsoleEvent, { type: "sync" }>>): ConsoleEvent => ({
  type: "sync",
  state: "idle",
  pack: null,
  picking: null,
  failed: false,
  fresh: true,
  ...more,
})

function replay(events: At[], reduce = false, until = 30_000) {
  let model: ConsoleModel = consoleReducer(INITIAL_CONSOLE, sync({}))
  const phases: Seen[] = []
  const sounds: { at: number; sound: Sound }[] = []
  // Kept in one object: the closure below changes them, which TypeScript does not follow.
  const timers: {
    beat: { at: number; phase: ConsolePhase } | null
    clip: { at: number; sound: Sound } | null
  } = { beat: null, clip: null }
  const queue = [...events].sort((a, b) => a.at - b.at)

  const apply = (at: number, event: ConsoleEvent) => {
    const before = model.phase
    model = consoleReducer(model, event)
    if (model.phase === before) return
    phases.push({ at, phase: model.phase })
    const wait = beatWait(model.phase, reduce)
    timers.beat = wait === undefined ? null : { at: at + wait, phase: model.phase }
    // A clip still waiting is dropped when its phase is over, as the hook's cleanup does.
    timers.clip = null
    const sound = soundFor(before, model.phase, reduce)
    if (!sound) return
    const delay = soundDelay(sound, reduce)
    if (delay === 0) sounds.push({ at, sound })
    else timers.clip = { at: at + delay, sound }
  }

  for (;;) {
    const { beat, clip } = timers
    const next = queue[0]?.at ?? Infinity
    const timer = Math.min(beat?.at ?? Infinity, clip?.at ?? Infinity)
    const at = Math.min(next, timer)
    if (at > until) break
    if (clip && clip.at === at) {
      sounds.push(clip)
      timers.clip = null
    } else if (beat && beat.at === at && at <= next) {
      const { phase } = beat
      timers.beat = null
      apply(at, { type: "beat", phase })
    } else {
      const item = queue.shift()
      if (!item) break
      apply(item.at, item.event)
    }
  }
  return { model, phases, sounds }
}

const firstAt = (seen: Seen[], phase: ConsolePhase) => seen.find((s) => s.phase === phase)?.at

/** A pick at 0 whose start call answers at 120 ms, and a machine running at `runningAt`. */
function startTaking(runningAt: number): At[] {
  const events: At[] = [
    { at: 0, event: sync({ picking: "pp4", fresh: false }) },
    { at: 120, event: sync({ fresh: false }) },
    { at: 130, event: sync({ state: "starting", pack: "pp4" }) },
  ]
  // Polled every 3 s meanwhile, as the shelf does.
  for (let t = 3_000; t < runningAt; t += 3_000) {
    events.push({ at: t, event: sync({ state: "starting", pack: "pp4" }) })
  }
  events.push({ at: runningAt, event: sync({ state: "running", pack: "pp4" }) })
  return events
}

const HOME = INSERT_TOTAL_MS

describe("the insert against the clock", () => {
  test("goes flight, line-up, push, click, in 3 to 3.5 s", () => {
    const { phases } = replay(startTaking(20_000))
    expect(phases.slice(0, 5)).toEqual([
      { at: 0, phase: "flying" },
      { at: INSERT_MS.flight, phase: "aligning" },
      { at: INSERT_MS.flight + INSERT_MS.lineUp, phase: "seating" },
      { at: HOME - INSERT_MS.latch, phase: "latching" },
      { at: HOME, phase: "booting" },
    ])
    expect(HOME).toBeGreaterThanOrEqual(3_000)
    expect(HOME).toBeLessThanOrEqual(3_500)
  })

  test("a fast machine (1 s): READY a short LOADING beat after the box is home", () => {
    const { phases, model } = replay(startTaking(1_000))
    expect(firstAt(phases, "ready")).toBe(HOME + INSERT_MS.loading)
    expect(model.phase).toBe("ready")
    // The machine was running from 1 s; the stage said starting until READY.
    for (const seen of phases.filter((s) => s.at < HOME + INSERT_MS.loading)) {
      expect(stageState(seen.phase, "running")).toBe("starting")
    }
  })

  test("a medium machine (5 s): LOADING holds until it is running", () => {
    const { phases } = replay(startTaking(5_000))
    expect(firstAt(phases, "booting")).toBe(HOME)
    expect(firstAt(phases, "ready")).toBe(5_000)
  })

  test("a slow machine (20 s): LOADING holds until it is running", () => {
    const { phases } = replay(startTaking(20_000))
    expect(firstAt(phases, "ready")).toBe(20_000)
  })

  test("the sounds keep step: slide mid-push, click home, bell at READY", () => {
    const { sounds } = replay(startTaking(1_000))
    const push = INSERT_MS.flight + INSERT_MS.lineUp
    expect(sounds).toEqual([
      { at: push + INSERT_MS.slideSound, sound: "insert" },
      { at: HOME - INSERT_MS.latch, sound: "latch" },
      { at: HOME + INSERT_MS.loading, sound: "ready" },
    ])
  })

  test("a refused start (409) mid-flight: the box arrives, is turned away, and goes home", () => {
    const { phases, sounds, model } = replay([
      { at: 0, event: sync({ picking: "pp4", fresh: false }) },
      { at: 150, event: sync({ failed: true, fresh: false }) },
    ])
    expect(phases.map((s) => s.phase)).toEqual([
      "flying",
      "rejecting",
      "leaving",
      "returning",
      "shelf",
    ])
    expect(firstAt(phases, "rejecting")).toBe(INSERT_MS.flight)
    expect(sounds).toEqual([{ at: INSERT_MS.flight, sound: "refused" }])
    expect(model.phase).toBe("shelf")
  })

  test("a refusal during the push cuts it, and the slide is not heard", () => {
    const push = INSERT_MS.flight + INSERT_MS.lineUp
    const { phases, sounds } = replay([
      { at: 0, event: sync({ picking: "pp4", fresh: false }) },
      { at: push + 100, event: sync({ failed: true, fresh: false }) },
    ])
    expect(firstAt(phases, "rejecting")).toBe(push + 100)
    expect(firstAt(phases, "latching")).toBeUndefined()
    expect(sounds).toEqual([{ at: push + 100, sound: "refused" }])
  })

  test("a machine error mid-insert is shown once the box is home, as a fault", () => {
    const { phases, sounds } = replay([
      { at: 0, event: sync({ picking: "pp4", fresh: false }) },
      { at: 120, event: sync({ fresh: false }) },
      { at: 900, event: sync({ state: "error", pack: "pp4" }) },
    ])
    expect(firstAt(phases, "fault")).toBe(HOME)
    expect(sounds.at(-1)).toEqual({ at: HOME, sound: "refused" })
  })

  test("reduced motion keeps the short path: home at once, READY as soon as it runs", () => {
    const { phases, sounds } = replay(startTaking(1_000), true)
    expect(firstAt(phases, "booting")).toBe(0)
    expect(firstAt(phases, "ready")).toBe(1_000)
    // No slide, since nothing travels; the click and the bell still sound.
    expect(sounds.map((s) => s.sound)).toEqual(["latch", "ready"])
  })

  test("reduced motion waits on no beat but the fade", () => {
    for (const phase of ["flying", "aligning", "seating", "latching", "booting"] as const) {
      expect(beatWait(phase, true)).toBe(0)
    }
    expect(beatWait("leaving", true)).toBe(150)
    expect(beatWait("ready", true)).toBeUndefined()
  })
})
