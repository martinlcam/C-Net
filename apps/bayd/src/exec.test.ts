import { describe, expect, test } from "bun:test"
import { exec, within } from "./exec"

const after = <T>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))

describe("within", () => {
  test("gives the result when it arrives in time", async () => {
    expect(await within(after(5, "done"), 200)).toBe("done")
  })

  test("gives null when the work is still going", async () => {
    expect(await within(after(200, "late"), 5)).toBeNull()
  })

  test("passes a failure on instead of swallowing it", async () => {
    const failing = after(5, null).then(() => {
      throw new Error("broke")
    })
    await expect(within(failing, 200)).rejects.toThrow("broke")
  })
})

describe("exec", () => {
  test("collects the output of a command that succeeds", async () => {
    expect(await exec("echo", ["hello"], 2000)).toEqual({ ok: true, out: "hello", timedOut: false })
  })

  test("reports a non-zero exit as not ok", async () => {
    const result = await exec("false", [], 2000)
    expect(result.ok).toBe(false)
    expect(result.timedOut).toBe(false)
  })

  test("settles with the error when the command does not exist", async () => {
    const result = await exec("no-such-command-here", [], 2000)
    expect(result.ok).toBe(false)
  })

  test("gives up on a command that outlasts its time", async () => {
    const result = await exec("sleep", ["5"], 50)
    expect(result).toEqual({ ok: false, out: "", timedOut: true })
  })
})
