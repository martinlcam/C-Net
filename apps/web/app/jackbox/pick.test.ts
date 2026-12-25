import { describe, expect, test } from "bun:test"
import { pickPack } from "./pick"

describe("a pick", () => {
  test("sends the start call in the click itself, before any timer has run", async () => {
    const order: string[] = []
    let timerRan = false
    setTimeout(() => {
      timerRan = true
    }, 0)
    const sent = pickPack({
      show: () => order.push("show"),
      goFull: () => order.push("full"),
      send: () => {
        order.push(timerRan ? "send late" : "send")
        return Promise.resolve()
      },
      done: () => order.push("done"),
    })
    // Synchronously, in the same turn as the click, before the stage is even drawn.
    expect(order).toEqual(["send", "show", "full"])
    await sent
    expect(order).toEqual(["send", "show", "full", "done"])
  })

  test("ends the pick when the call fails, so the box is turned away", async () => {
    let done = false
    await pickPack({
      show: () => {},
      goFull: () => {},
      send: () => Promise.reject(new Error("409")),
      done: () => {
        done = true
      },
    })
    expect(done).toBe(true)
  })
})
