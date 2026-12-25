import type { JackboxStatus, ShelfState } from "@/lib/jackbox-api"
import { withPick } from "./fullscreen"

/*
 * What the drawn console is doing, as the page shows it. The machine's own state (ShelfState)
 * changes in jumps, between polls; this follows it one beat at a time, so a box is always seen
 * going in before it boots and coming out before it is back on the shelf.
 *
 *   shelf > flying > aligning > seating > latching > booting > ready
 *   flying, aligning, seating (a start refused on the way in) > rejecting > ejected > ...
 *   ready, booting > unlatching > ejecting > ejected > leaving > returning > shelf
 *   booting (a start the machine refused) > unlatching > rejecting > ejected > ...
 *   fault > ejecting > ...
 */
export type ConsolePhase =
  /** The machine has not answered yet. */
  | "unknown"
  | "shelf"
  /** The box is on its way from the shelf to the slot. */
  | "flying"
  /** It hangs over the slot, lining up. */
  | "aligning"
  /** Pushed down into the slot, */
  | "seating"
  /** and the last click home. */
  | "latching"
  | "booting"
  | "ready"
  /** The machine reports an error: the box sits half out. */
  | "fault"
  /** The eject key goes down, and the screen goes dark, before the box moves. */
  | "unlatching"
  /** A start that never took: the box is spat back out. */
  | "rejecting"
  | "ejecting"
  /** Out of the slot, held above it until the machine is idle. */
  | "ejected"
  /** The screen fades before the box goes home. */
  | "leaving"
  | "returning"

/*
 * The insert, in ms, step by step: the one place to tune it. It is slow on purpose, and the
 * only motion on the site allowed to be: the start call goes out in the click, so the machine
 * is loading the whole time the box is going in, and the wait once it is home is short or none.
 * About 3.2 s in all; reduced motion skips it (use-console.ts).
 */
export const INSERT_MS = {
  /** From the shelf (or the screen's edge) to just above the slot. */
  flight: 1400,
  /** Hanging over the slot, settling down into line with it. */
  lineUp: 450,
  /** The slow push down, most of the way in. */
  push: 1100,
  /** The last bit home, and the click. */
  latch: 250,
  /** The least LOADING shows for once the box is home, however fast the machine was. */
  loading: 400,
  /** When the slide is heard, counted from the start of the push. */
  slideSound: 350,
}

/** How the slow steps of the insert move: easing in and out, unlike the site's snap. */
export const INSERT_EASE = [0.45, 0, 0.25, 1] as const

/** The whole insert, from the box leaving the shelf to its click home. */
export const INSERT_TOTAL_MS =
  INSERT_MS.flight + INSERT_MS.lineUp + INSERT_MS.push + INSERT_MS.latch

/** How long each timed phase lasts, in ms. The others hold until the machine says otherwise. */
export const BEAT_MS: Partial<Record<ConsolePhase, number>> = {
  flying: INSERT_MS.flight,
  aligning: INSERT_MS.lineUp,
  seating: INSERT_MS.push,
  latching: INSERT_MS.latch,
  /* Only a box this page saw go in waits it out (owesLoading); booting otherwise holds. */
  booting: INSERT_MS.loading,
  unlatching: 150,
  rejecting: 300,
  ejecting: 300,
  leaving: 150,
  returning: 300,
}

/**
 * How long the page waits before a timed phase's beat, or undefined for one that holds.
 * Reduced motion: nothing travels, so the insert is as short as it was (every step at once) and
 * only the fade keeps its time.
 */
export function beatWait(phase: ConsolePhase, reduce: boolean): number | undefined {
  const ms = BEAT_MS[phase]
  if (ms === undefined) return undefined
  return reduce && phase !== "leaving" ? 0 : ms
}

export type ConsoleModel = {
  phase: ConsolePhase
  /** The pack in the machine, or on its way in or out. */
  pack: string | null
  /** The machine itself has reported this pack loaded, so it was not only a click. */
  confirmed: boolean
  /** The box has just clicked home: LOADING is shown for its beat before READY may follow. */
  owesLoading: boolean
  /** A pack this page asked to start, shown going in before the machine answers. */
  picked: string | null
  /** Statuses seen since that call answered; null while it is still out. */
  pickedSeen: number | null
  /** The machine's last word. */
  state: ShelfState | null
  loaded: string | null
}

export type ConsoleEvent =
  | {
      type: "sync"
      state: ShelfState | null
      pack: string | null
      /** The pack a start call is out for, from this page. */
      picking: string | null
      /** That call failed with something to show. */
      failed: boolean
      /** This is a status not seen before, not just a re-render. */
      fresh: boolean
    }
  /** The timed phase named has run its time. */
  | { type: "beat"; phase: ConsolePhase }

export const INITIAL_CONSOLE: ConsoleModel = {
  phase: "unknown",
  pack: null,
  confirmed: false,
  owesLoading: false,
  picked: null,
  pickedSeen: null,
  state: null,
  loaded: null,
}

/*
 * A status that was already on its way when the start call answered can still say idle. So a
 * start with nothing to show for it is only given up after this many statuses.
 */
const PICK_PATIENCE = 2

type Want = { kind: "none" } | { kind: "boot" | "ready" | "fault" | "out"; pack: string | null }

function machineWant(state: ShelfState | null, pack: string | null): Want {
  switch (state) {
    case "starting":
      return { kind: "boot", pack }
    case "running":
      return { kind: "ready", pack }
    case "error":
      return { kind: "fault", pack }
    case "stopping":
    case "resetting":
      return { kind: "out", pack }
    default:
      return { kind: "none" }
  }
}

function want(model: ConsoleModel): Want {
  const real = machineWant(model.state, model.loaded)
  if (real.kind !== "none") return real
  return model.picked ? { kind: "boot", pack: model.picked } : real
}

const IN_PHASE = { boot: "booting", ready: "ready", fault: "fault" } as const

/** Where a box that is in the slot, or just arrived in it, goes next. */
function fromSlot(model: ConsoleModel, w: Want): ConsolePhase {
  if (w.kind === "none") return model.confirmed ? "ejecting" : "rejecting"
  if (w.kind === "out" || w.pack !== model.pack) return "ejecting"
  return IN_PHASE[w.kind]
}

/** The way out of the slot starts with the key, whichever way the box then leaves. */
function seated(phase: ConsolePhase): ConsolePhase {
  return phase === "ejecting" || phase === "rejecting" ? "unlatching" : phase
}

/*
 * A box not yet home that the slot would now spit out (its start was refused, or never took,
 * or the machine is stopping) is not pushed in only to come out: it goes back up from where it
 * is. Null while it is still wanted.
 */
function turnedAway(model: ConsoleModel): ConsolePhase | null {
  const next = fromSlot(model, want(model))
  return next === "rejecting" || next === "ejecting" ? next : null
}

/* The first answer is shown as it stands: a game already in is not put in again. */
function settleUnknown(model: ConsoleModel, w: Want): ConsoleModel {
  if (model.state === null) return model
  if (w.kind === "none") return { ...model, phase: "shelf", pack: null, confirmed: false }
  const phase = w.kind === "out" ? "ejected" : IN_PHASE[w.kind]
  return { ...model, phase, pack: w.pack, confirmed: true }
}

function settleShelf(model: ConsoleModel, w: Want): ConsoleModel {
  if (w.kind === "none") return model
  if (w.kind === "out") return { ...model, phase: "ejected", pack: w.pack, confirmed: true }
  // A box sent off by a click alone has yet to be taken by the machine.
  return { ...model, phase: "flying", pack: w.pack, confirmed: model.picked === null }
}

function settleFault(model: ConsoleModel, w: Want): ConsoleModel {
  const next = fromSlot(model, w)
  if (next === "fault") return model
  // Out of a fault and loading again: pushed back down first.
  return { ...model, phase: next === "booting" || next === "ready" ? "seating" : "ejecting" }
}

function settleEjected(model: ConsoleModel, w: Want): ConsoleModel {
  if (w.kind === "out") return model
  if (w.kind !== "none" && w.pack === model.pack) return { ...model, phase: "seating" }
  return { ...model, phase: "leaving" }
}

/* Move on from a phase that holds, if the machine now wants something else. */
function settle(model: ConsoleModel): ConsoleModel {
  const w = want(model)
  switch (model.phase) {
    case "unknown":
      return settleUnknown(model, w)
    case "shelf":
      return settleShelf(model, w)
    case "aligning":
    case "seating": {
      const out = turnedAway(model)
      return out ? { ...model, phase: out } : model
    }
    case "booting":
    case "ready": {
      const phase = seated(fromSlot(model, w))
      // READY waits for LOADING's beat; anything else (a fault, an eject) goes at once.
      if (phase === "ready" && model.phase === "booting" && model.owesLoading) return model
      return phase === model.phase ? model : { ...model, phase, owesLoading: false }
    }
    case "fault":
      return settleFault(model, w)
    case "ejected":
      return settleEjected(model, w)
    default:
      return model
  }
}

function beat(model: ConsoleModel): ConsoleModel {
  switch (model.phase) {
    case "flying":
      return { ...model, phase: turnedAway(model) ?? "aligning" }
    case "aligning":
      return { ...model, phase: turnedAway(model) ?? "seating" }
    case "seating":
      return { ...model, phase: "latching" }
    case "latching": {
      const next = seated(fromSlot(model, want(model)))
      // Home. A machine already running still shows LOADING for a beat, so the words go in order.
      return next === "booting" || next === "ready"
        ? { ...model, phase: "booting", owesLoading: true }
        : { ...model, phase: next }
    }
    case "booting":
      return model.owesLoading ? settle({ ...model, owesLoading: false }) : model
    case "unlatching":
      // The key is down: the box comes out even if the machine has since changed its mind.
      return {
        ...model,
        phase: fromSlot(model, want(model)) === "rejecting" ? "rejecting" : "ejecting",
      }
    case "rejecting":
    case "ejecting":
      return settle({ ...model, phase: "ejected" })
    case "leaving":
      return { ...model, phase: "returning" }
    case "returning":
      return settle({ ...model, phase: "shelf", pack: null, confirmed: false })
    default:
      return model
  }
}

function notePick(model: ConsoleModel, event: Extract<ConsoleEvent, { type: "sync" }>) {
  if (event.picking) return { picked: event.picking, pickedSeen: null }
  if (!model.picked) return { picked: null, pickedSeen: null }
  // The call has answered. A failure, or the machine taking the pack, ends the guess at once.
  if (model.pickedSeen === null) {
    return event.failed
      ? { picked: null, pickedSeen: null }
      : { picked: model.picked, pickedSeen: 0 }
  }
  const seen = model.pickedSeen + (event.fresh ? 1 : 0)
  return seen >= PICK_PATIENCE
    ? { picked: null, pickedSeen: null }
    : { picked: model.picked, pickedSeen: seen }
}

export function consoleReducer(model: ConsoleModel, event: ConsoleEvent): ConsoleModel {
  if (event.type === "beat") return event.phase === model.phase ? beat(model) : model
  const next: ConsoleModel = {
    ...model,
    ...notePick(model, event),
    state: event.state,
    loaded: event.pack,
  }
  const real = machineWant(next.state, next.loaded)
  if (real.kind !== "none") {
    // The machine has spoken for itself: the click's guess is no longer needed.
    next.picked = null
    next.pickedSeen = null
    if (real.pack === next.pack && next.phase !== "shelf" && next.phase !== "unknown")
      next.confirmed = true
  }
  return settle(next)
}

/** The stage is on the page: from the box leaving the shelf until the screen has faded. */
export function stageShown(phase: ConsolePhase): boolean {
  return phase !== "unknown" && phase !== "shelf" && phase !== "returning"
}

/** The box is going in, or home and booting: the machine is loading, as far as the page says. */
function inserting(phase: ConsolePhase): boolean {
  return (
    phase === "flying" ||
    phase === "aligning" ||
    phase === "seating" ||
    phase === "latching" ||
    phase === "booting"
  )
}

/*
 * The state the stage is drawn for. While the box is going in it is starting, whatever the
 * machine says, unless it is stopping: a machine that is running already offers its play key
 * only at READY, and an error is told once the box is home (the fault). Otherwise the machine's
 * own, whenever it has a game; with none, the stage is only still up for a box on its way in
 * (a click the machine has yet to answer) or on its way out (the machine went idle first).
 */
export function stageState(phase: ConsolePhase, state: ShelfState | null): ShelfState {
  const ending = state === "stopping" || state === "resetting"
  if (inserting(phase) && !ending) return "starting"
  if (machineWant(state, null).kind !== "none" && state) return state
  return inserting(phase) ? "starting" : "stopping"
}

/*
 * The status the stage is drawn for, or null while the stage is not on the page: the machine's
 * own wherever it has a game, otherwise made to say what the box is doing. `pack` is the box in
 * the console or on its way.
 */
export function stageStatus(
  status: JackboxStatus | null,
  phase: ConsolePhase,
  pack: string | null
): JackboxStatus | null {
  if (!status || !stageShown(phase)) return null
  const state = stageState(phase, status.state)
  if (state === status.state) return status
  // A box on its way in is drawn as any pick is (withPick); one on its way out, as stopping.
  const drawn = state === "starting" ? withPick(status, pack) : status
  return drawn?.state === state ? drawn : { ...status, state, pack }
}

/*
 * Two phases wait on the browser before their clock starts, so the box is never in the air
 * while the screen changes size under it:
 *
 *   flying   a pick that asked for full screen waits until the browser has answered (`asked`);
 *   leaving  a box going home from a full screen (`full`) waits until the screen is back on
 *            the page.
 */
export function waitsOnScreen(phase: ConsolePhase, asked: boolean, full: boolean): boolean {
  return (phase === "flying" && asked) || (phase === "leaving" && full)
}
