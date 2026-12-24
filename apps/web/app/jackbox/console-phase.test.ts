import { describe, expect, test } from "bun:test"
import type { JackboxStatus, ShelfState } from "@/lib/jackbox-api"
import {
  BEAT_MS,
  type ConsoleEvent,
  type ConsoleModel,
  type ConsolePhase,
  consoleReducer,
  INITIAL_CONSOLE,
  stageShown,
  stageState,
  stageStatus,
  waitsOnScreen,
} from "./console-phase"

type Sync = Partial<Omit<Extract<ConsoleEvent, { type: "sync" }>, "type">>

/** A status from the machine: fresh, with no call out, unless said otherwise. */
const status = (state: ShelfState | null, pack: string | null = null, more: Sync = {}) =>
  ({ type: "sync", state, pack, picking: null, failed: false, fresh: true, ...more }) as const

function run(model: ConsoleModel, ...events: ConsoleEvent[]): ConsoleModel {
  return events.reduce(consoleReducer, model)
}

/** Let every timed phase run out, as the page's timers would, noting each phase passed. */
function play(model: ConsoleModel): { model: ConsoleModel; passed: ConsolePhase[] } {
  const passed: ConsolePhase[] = []
  let now = model
  while (BEAT_MS[now.phase] !== undefined) {
    now = consoleReducer(now, { type: "beat", phase: now.phase })
    passed.push(now.phase)
  }
  return { model: now, passed }
}

const idle = run(INITIAL_CONSOLE, status("idle"))
const click = status("idle", null, { picking: "pp4", fresh: false })
const answered = status("idle", null, { fresh: false })

describe("the console's phases", () => {
  test("nothing is shown until the machine has answered", () => {
    expect(INITIAL_CONSOLE.phase).toBe("unknown")
    expect(stageShown("unknown")).toBe(false)
    expect(idle.phase).toBe("shelf")
  })

  test("a game already in when the page opens is not put in again", () => {
    expect(run(INITIAL_CONSOLE, status("running", "pp4"))).toMatchObject({
      phase: "ready",
      pack: "pp4",
    })
    expect(run(INITIAL_CONSOLE, status("starting", "pp4")).phase).toBe("booting")
    expect(run(INITIAL_CONSOLE, status("error", "pp4")).phase).toBe("fault")
    expect(run(INITIAL_CONSOLE, status("stopping", "pp4")).phase).toBe("ejected")
  })

  test("a click sends the box off before the machine answers", () => {
    const flying = run(idle, click)
    expect(flying).toMatchObject({ phase: "flying", pack: "pp4", confirmed: false })
    expect(stageShown(flying.phase)).toBe(true)
    expect(stageState(flying.phase, "idle")).toBe("starting")
  })

  test("the box goes in, clicks home, and boots for as long as the start takes", () => {
    const { model, passed } = play(run(idle, click))
    expect(passed).toEqual(["seating", "latching", "booting"])
    // A start of 20 s: every poll in between still says starting.
    let held = run(model, answered, status("starting", "pp4"))
    for (let i = 0; i < 7; i++) held = run(held, status("starting", "pp4"))
    expect(held).toMatchObject({ phase: "booting", confirmed: true })
    expect(run(held, status("running", "pp4")).phase).toBe("ready")
  })

  test("a machine that is running before the box is home is not kept waiting", () => {
    const seating = run(idle, click, { type: "beat", phase: "flying" }, status("running", "pp4"))
    expect(seating.phase).toBe("seating")
    // The stage is drawn for the machine's own state, so the stream can show at once.
    expect(stageState(seating.phase, "running")).toBe("running")
    expect(play(seating).model.phase).toBe("ready")
  })

  test("a start that is refused spits the box out and sends it home", () => {
    const booting = play(run(idle, click)).model
    const refused = run(booting, status("idle", null, { failed: true, fresh: false }))
    expect(refused.phase).toBe("unlatching")
    const { model, passed } = play(refused)
    expect(passed).toEqual(["rejecting", "leaving", "returning", "shelf"])
    expect(model).toMatchObject({ phase: "shelf", pack: null })
  })

  test("a start refused while the box is still going in lets it arrive first", () => {
    const refused = run(idle, click, status("idle", null, { failed: true, fresh: false }))
    expect(refused.phase).toBe("flying")
    expect(play(refused).passed).toEqual([
      "seating",
      "latching",
      "unlatching",
      "rejecting",
      "leaving",
      "returning",
      "shelf",
    ])
  })

  test("one late idle status after the call answered does not spit the box out", () => {
    const booting = play(run(idle, click)).model
    const late = run(booting, answered, status("idle"))
    expect(late.phase).toBe("booting")
    expect(run(late, status("starting", "pp4")).phase).toBe("booting")
    // Two in a row, and nothing was started after all.
    expect(run(late, status("idle")).phase).toBe("unlatching")
  })

  test("a start by someone else is watched going in too", () => {
    const flying = run(idle, status("starting", "pp2"))
    expect(flying).toMatchObject({ phase: "flying", pack: "pp2", confirmed: true })
    expect(play(flying).model.phase).toBe("booting")
  })

  test("the machine reporting an error leaves the box half out until it is cleared", () => {
    const booting = run(play(run(idle, click)).model, answered, status("starting", "pp4"))
    const fault = run(booting, status("error", "pp4"))
    expect(fault.phase).toBe("fault")
    expect(run(fault, status("error", "pp4")).phase).toBe("fault")
    const cleared = run(fault, status("idle"))
    expect(cleared.phase).toBe("ejecting")
    expect(play(cleared).model.phase).toBe("shelf")
  })

  test("a restart out of an error pushes the same box back down", () => {
    const fault = run(INITIAL_CONSOLE, status("error", "pp4"))
    const again = run(fault, status("starting", "pp4"))
    expect(again.phase).toBe("seating")
    expect(play(again).model.phase).toBe("booting")
  })

  test("eject holds the box out until the machine is idle, then sends it home", () => {
    const ready = run(INITIAL_CONSOLE, status("running", "pp4"))
    const out = play(run(ready, status("stopping", "pp4")))
    expect(out.passed).toEqual(["ejecting", "ejected"])
    const held = run(out.model, status("resetting", "pp4"), status("resetting", "pp4"))
    expect(held.phase).toBe("ejected")
    expect(stageState(held.phase, "resetting")).toBe("resetting")
    const home = play(run(held, status("idle")))
    expect(home.passed).toEqual(["returning", "shelf"])
    expect(home.model.pack).toBeNull()
  })

  test("a game that ended between two polls still comes out before it is home", () => {
    const ready = run(INITIAL_CONSOLE, status("running", "pp4"))
    const gone = run(ready, status("idle"))
    expect(gone.phase).toBe("unlatching")
    expect(stageShown(gone.phase)).toBe(true)
    expect(stageState(gone.phase, "idle")).toBe("stopping")
    expect(play(gone).passed).toEqual(["ejecting", "leaving", "returning", "shelf"])
    // Offline hides the stage as before, by the same way out.
    expect(run(ready, status("offline")).phase).toBe("unlatching")
  })

  test("a restart puts the box that came out straight back in", () => {
    const out = play(run(INITIAL_CONSOLE, status("running", "pp4"), status("stopping", "pp4")))
    const again = run(out.model, status("starting", "pp4"))
    expect(again.phase).toBe("seating")
  })

  test("another pack takes the first one's place by way of the shelf", () => {
    const ready = run(INITIAL_CONSOLE, status("running", "pp4"))
    const swapped = play(run(ready, status("starting", "pp7")))
    expect(swapped.passed).toEqual([
      "ejecting",
      "leaving",
      "returning",
      "flying",
      "seating",
      "latching",
      "booting",
    ])
    expect(swapped.model.pack).toBe("pp7")
  })

  test("a start the machine takes while the key is going down still comes out first", () => {
    const booting = play(run(idle, click)).model
    const late = run(booting, answered, status("idle"), status("idle"))
    expect(late.phase).toBe("unlatching")
    const taken = play(run(late, status("starting", "pp4")))
    expect(taken.passed).toEqual(["ejecting", "seating", "latching", "booting"])
  })

  test("a beat for a phase already left is ignored", () => {
    const ready = run(INITIAL_CONSOLE, status("running", "pp4"))
    expect(run(ready, { type: "beat", phase: "flying" })).toBe(ready)
  })

  test("no timed phase runs longer than the house limit", () => {
    for (const ms of Object.values(BEAT_MS)) expect(ms).toBeLessThanOrEqual(300)
  })
})

describe("the status the stage is drawn for", () => {
  const machine: JackboxStatus = {
    state: "idle",
    pack: null,
    owner: null,
    youAreOwner: false,
    seated: false,
    seatsUsed: 0,
    cap: 8,
    canStart: true,
    canStop: false,
    canModerate: false,
    error: null,
    packs: ["pp4"],
  }

  test("there is none while the stage is off the page", () => {
    expect(stageStatus(null, "flying", "pp4")).toBeNull()
    expect(stageStatus(machine, "shelf", null)).toBeNull()
    expect(stageStatus(machine, "returning", "pp4")).toBeNull()
  })

  test("the machine's own is used as it is while it has a game", () => {
    const running: JackboxStatus = { ...machine, state: "running", pack: "pp4", canStop: true }
    expect(stageStatus(running, "ready", "pp4")).toBe(running)
    expect(stageStatus(running, "seating", "pp4")).toBe(running)
  })

  test("a box on its way in is starting, and cannot be started or stopped", () => {
    const drawn = stageStatus(machine, "flying", "pp4")
    expect(drawn?.state).toBe("starting")
    expect(drawn?.pack).toBe("pp4")
    expect(drawn?.canStart).toBe(false)
    expect(drawn?.canStop).toBe(false)
  })

  test("a box on its way out of an idle machine is stopping, and keeps its pack", () => {
    const drawn = stageStatus(machine, "ejected", "pp4")
    expect(drawn?.state).toBe("stopping")
    expect(drawn?.pack).toBe("pp4")
    expect(stageStatus(machine, "leaving", "pp4")?.state).toBe("stopping")
  })
})

describe("waiting on the browser's full screen", () => {
  test("a picked box waits only while a request is unanswered", () => {
    expect(waitsOnScreen("flying", true, false)).toBe(true)
    expect(waitsOnScreen("flying", false, false)).toBe(false)
    expect(waitsOnScreen("flying", false, true)).toBe(false)
  })

  test("a box going home waits only while the screen is still full", () => {
    expect(waitsOnScreen("leaving", false, true)).toBe(true)
    expect(waitsOnScreen("leaving", false, false)).toBe(false)
  })

  test("no other phase waits", () => {
    expect(waitsOnScreen("seating", true, true)).toBe(false)
    expect(waitsOnScreen("ready", true, true)).toBe(false)
  })
})
