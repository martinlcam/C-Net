import { describe, expect, test } from "bun:test"
import type { JackboxStatus, ShelfState } from "@/lib/jackbox-api"
import {
  BEAT_MS,
  type ConsoleEvent,
  type ConsoleModel,
  type ConsolePhase,
  consoleReducer,
  INITIAL_CONSOLE,
  INSERT_MS,
  INSERT_TOTAL_MS,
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
    const next = consoleReducer(now, { type: "beat", phase: now.phase })
    // A phase that holds (booting, once LOADING has had its beat) lets the beat go by.
    if (next === now) break
    if (next.phase !== now.phase) passed.push(next.phase)
    now = next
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
    expect(passed).toEqual(["aligning", "seating", "latching", "booting"])
    // A start of 20 s: every poll in between still says starting.
    let held = run(model, answered, status("starting", "pp4"))
    for (let i = 0; i < 7; i++) held = run(held, status("starting", "pp4"))
    expect(held).toMatchObject({ phase: "booting", confirmed: true })
    expect(run(held, status("running", "pp4")).phase).toBe("ready")
  })

  test("a machine running before the box is home waits for the insert and a beat of LOADING", () => {
    const beat = (phase: ConsolePhase) => ({ type: "beat", phase }) as const
    // A 1 s start: the machine is running while the box is still in the air.
    const flying = run(idle, click, answered, status("running", "pp4"))
    expect(flying.phase).toBe("flying")
    // Not READY, and no play key, until the box is home: the stage says starting.
    for (const phase of ["flying", "aligning", "seating", "latching"] as const) {
      expect(stageState(phase, "running")).toBe("starting")
    }
    const home = run(flying, beat("flying"), beat("aligning"), beat("seating"), beat("latching"))
    expect(home).toMatchObject({ phase: "booting", owesLoading: true })
    expect(stageState(home.phase, "running")).toBe("starting")
    // More statuses in the LOADING beat do not cut it short.
    expect(run(home, status("running", "pp4")).phase).toBe("booting")
    const ready = run(home, beat("booting"))
    expect(ready).toMatchObject({ phase: "ready", owesLoading: false })
    expect(stageState(ready.phase, "running")).toBe("running")
  })

  test("a machine slower than the insert holds LOADING until it is running", () => {
    // A 5 s or 20 s start: home after 3.2 s, the LOADING beat runs out, and booting holds.
    const home = play(run(idle, click, answered, status("starting", "pp4"))).model
    expect(home).toMatchObject({ phase: "booting", owesLoading: false })
    expect(run(home, status("starting", "pp4")).phase).toBe("booting")
    expect(run(home, status("running", "pp4")).phase).toBe("ready")
  })

  test("READY needs both the box home and the machine running", () => {
    const beat = (phase: ConsolePhase) => ({ type: "beat", phase }) as const
    // Running, mid-insert: not ready.
    const seating = run(idle, click, beat("flying"), beat("aligning"), status("running", "pp4"))
    expect(seating.phase).toBe("seating")
    // Home, but not running: not ready.
    const booting = play(run(idle, click, answered, status("starting", "pp4"))).model
    expect(booting.phase).toBe("booting")
    // Both: ready.
    expect(play(seating).model.phase).toBe("ready")
    expect(run(booting, status("running", "pp4")).phase).toBe("ready")
  })

  test("a machine error during the insert is told once the box is home", () => {
    const beat = (phase: ConsolePhase) => ({ type: "beat", phase }) as const
    const seating = run(idle, click, answered, beat("flying"), beat("aligning"))
    const erred = run(seating, status("error", "pp4"))
    expect(erred.phase).toBe("seating")
    expect(stageState(erred.phase, "error")).toBe("starting")
    expect(play(erred).passed).toEqual(["latching", "fault"])
  })

  test("a start that is refused spits the box out and sends it home", () => {
    const booting = play(run(idle, click)).model
    const refused = run(booting, status("idle", null, { failed: true, fresh: false }))
    expect(refused.phase).toBe("unlatching")
    const { model, passed } = play(refused)
    expect(passed).toEqual(["rejecting", "leaving", "returning", "shelf"])
    expect(model).toMatchObject({ phase: "shelf", pack: null })
  })

  test("a start refused in the air lets the box arrive, then sends it back without going in", () => {
    const refused = run(idle, click, status("idle", null, { failed: true, fresh: false }))
    expect(refused.phase).toBe("flying")
    expect(play(refused).passed).toEqual(["rejecting", "leaving", "returning", "shelf"])
  })

  test("a start refused while the box lines up or is pushed in brings it back up from there", () => {
    const beat = (phase: ConsolePhase) => ({ type: "beat", phase }) as const
    const no = status("idle", null, { failed: true, fresh: false })
    const aligning = run(idle, click, beat("flying"))
    expect(aligning.phase).toBe("aligning")
    expect(run(aligning, no).phase).toBe("rejecting")
    const seating = run(aligning, beat("aligning"))
    expect(seating.phase).toBe("seating")
    const cut = run(seating, no)
    expect(cut.phase).toBe("rejecting")
    // The push's own beat, still on its way, then finds the box gone from it.
    expect(run(cut, beat("seating"))).toBe(cut)
    expect(play(cut).passed).toEqual(["leaving", "returning", "shelf"])
  })

  test("a start that is answered but never taken stays patient through the insert", () => {
    const beat = (phase: ConsolePhase) => ({ type: "beat", phase }) as const
    const seating = run(idle, click, answered, beat("flying"), beat("aligning"), status("idle"))
    expect(seating.phase).toBe("seating")
    expect(run(seating, status("idle")).phase).toBe("rejecting")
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
      "aligning",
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

  test("only the insert runs longer than the house limit", () => {
    const slow = new Set<ConsolePhase>(["flying", "aligning", "seating", "booting"])
    for (const [phase, ms] of Object.entries(BEAT_MS) as [ConsolePhase, number][]) {
      if (!slow.has(phase)) expect(ms).toBeLessThanOrEqual(300)
    }
  })

  test("the insert takes 3 to 3.5 s, and LOADING's own beat is short", () => {
    expect(INSERT_TOTAL_MS).toBeGreaterThanOrEqual(3000)
    expect(INSERT_TOTAL_MS).toBeLessThanOrEqual(3500)
    expect(
      (BEAT_MS.flying ?? 0) +
        (BEAT_MS.aligning ?? 0) +
        (BEAT_MS.seating ?? 0) +
        (BEAT_MS.latching ?? 0)
    ).toBe(INSERT_TOTAL_MS)
    expect(INSERT_MS.loading).toBeGreaterThanOrEqual(300)
    expect(INSERT_MS.loading).toBeLessThanOrEqual(500)
    expect(INSERT_MS.slideSound).toBeLessThan(INSERT_MS.push)
  })

  test("the way out keeps its beats", () => {
    expect(BEAT_MS).toMatchObject({
      unlatching: 150,
      rejecting: 300,
      ejecting: 300,
      leaving: 150,
      returning: 300,
    })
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
    expect(stageStatus(running, "ejected", "pp4")).toBe(running)
  })

  test("a machine already running is drawn as starting until the box is home", () => {
    const running: JackboxStatus = { ...machine, state: "running", pack: "pp4", canStop: true }
    expect(stageStatus(running, "seating", "pp4")?.state).toBe("starting")
    expect(stageStatus(running, "booting", "pp4")?.state).toBe("starting")
    expect(stageStatus(running, "ready", "pp4")?.state).toBe("running")
    const stopping: JackboxStatus = { ...running, state: "stopping" }
    expect(stageStatus(stopping, "seating", "pp4")).toBe(stopping)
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
