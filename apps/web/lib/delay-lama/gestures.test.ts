import { expect, test } from "bun:test"
import { RangeTouchGate, SendQueue, wheelTurns } from "./gestures"

test("a swipe up the page that starts on a slider does not move it", () => {
  const gate = new RangeTouchGate()
  gate.down("touch", 200, 400)
  // Chrome moves the slider to the finger as it lands
  expect(gate.change(0.92)).toBeNull()
  expect(gate.move(200.5, 380)).toBeNull()
  expect(gate.change(0.93)).toBeNull()
  // the browser takes the touch to scroll; the slider may still report changes until it lifts
  gate.cancel()
  expect(gate.change(0.95)).toBeNull()
  gate.end()
})

test("a touch the browser takes before it has moved does not move the slider", () => {
  const gate = new RangeTouchGate()
  gate.down("touch", 30, 400)
  expect(gate.change(0)).toBeNull()
  gate.cancel()
  expect(gate.up()).toBeNull()
})

test("a drag along the slider sets it, from where the finger landed", () => {
  const gate = new RangeTouchGate()
  gate.down("touch", 100, 400)
  expect(gate.change(0.4)).toBeNull()
  expect(gate.move(103, 401)).toBeNull()
  expect(gate.move(110, 402)).toBe(0.4)
  expect(gate.change(0.45)).toBe(0.45)
  expect(gate.move(140, 420)).toBeNull()
  expect(gate.change(0.6)).toBe(0.6)
  expect(gate.up()).toBeNull()
})

test("a tap sets the slider when the finger lifts", () => {
  const gate = new RangeTouchGate()
  gate.down("touch", 100, 400)
  expect(gate.change(0.4)).toBeNull()
  expect(gate.up()).toBe(0.4)
  gate.end()
})

test("a mouse, a pen and the keyboard set the slider at once", () => {
  const gate = new RangeTouchGate()
  expect(gate.change(0.1)).toBe(0.1)
  gate.down("mouse", 100, 400)
  expect(gate.change(0.2)).toBe(0.2)
  expect(gate.move(100, 300)).toBeNull()
  expect(gate.change(0.3)).toBe(0.3)
  gate.down("pen", 100, 400)
  expect(gate.change(0.4)).toBe(0.4)
})

test("the keyboard works again after a touch that scrolled", () => {
  const gate = new RangeTouchGate()
  gate.down("touch", 100, 400)
  gate.change(0.9)
  gate.move(100, 300)
  gate.cancel()
  gate.end()
  expect(gate.change(0.5)).toBe(0.5)
})

test("a panel control takes the wheel only once it has the focus", () => {
  const control = {} as Element
  expect(wheelTurns(control, null)).toBe(false)
  expect(wheelTurns(control, {} as Element)).toBe(false)
  expect(wheelTurns(control, control)).toBe(true)
})

/** a promise and the function that resolves it */
function pending(): { promise: Promise<void>; resolve: () => void } {
  let resolve = () => {}
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

const settle = () => new Promise((r) => setTimeout(r, 0))

test("sends go out in the order they were asked for, whichever start finishes first", async () => {
  const queue = new SendQueue()
  const sent: string[] = []
  // the first start is the context being made; the later ones are resumes, which finish sooner
  const first = pending()
  const second = pending()
  const third = pending()
  queue.after(first.promise, () => sent.push("delay 0.79"))
  queue.after(second.promise, () => sent.push("delay 0.78"))
  queue.after(third.promise, () => sent.push("delay 0.77"))
  third.resolve()
  second.resolve()
  await settle()
  expect(sent).toEqual([])
  first.resolve()
  await settle()
  expect(sent).toEqual(["delay 0.79", "delay 0.78", "delay 0.77"])
})

test("a key let go while the worklet loads still sends its note-off, after its note-on", async () => {
  const queue = new SendQueue()
  const sent: string[] = []
  const loading = pending()
  queue.after(loading.promise, () => sent.push("noteOn"))
  queue.next(() => sent.push("noteOff"))
  await settle()
  expect(sent).toEqual([])
  loading.resolve()
  await settle()
  expect(sent).toEqual(["noteOn", "noteOff"])
})

test("a start that fails drops its send and lets the next through", async () => {
  const queue = new SendQueue()
  const sent: string[] = []
  queue.after(Promise.reject(new Error("no worklet")), () => sent.push("lost"))
  queue.after(Promise.resolve(), () => sent.push("kept"))
  await settle()
  expect(sent).toEqual(["kept"])
})
