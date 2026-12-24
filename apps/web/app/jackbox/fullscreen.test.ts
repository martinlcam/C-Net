import { afterEach, describe, expect, test } from "bun:test"
import type { JackboxStatus } from "@/lib/jackbox-api"
import {
  autoFullscreenWanted,
  enterFullscreen,
  isFullscreenKey,
  isTypingTarget,
  withPick,
} from "./fullscreen"

const press = (key: string, more: Partial<Parameters<typeof isFullscreenKey>[0]> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  repeat: false,
  isComposing: false,
  defaultPrevented: false,
  target: { tagName: "BODY" },
  ...more,
})

describe("the F key", () => {
  test("f and F toggle, other keys do not", () => {
    expect(isFullscreenKey(press("f"))).toBe(true)
    expect(isFullscreenKey(press("F"))).toBe(true)
    expect(isFullscreenKey(press("g"))).toBe(false)
    expect(isFullscreenKey(press("Escape"))).toBe(false)
  })

  test("with a modifier it is left to the browser (Ctrl+F is find)", () => {
    expect(isFullscreenKey(press("f", { ctrlKey: true }))).toBe(false)
    expect(isFullscreenKey(press("f", { metaKey: true }))).toBe(false)
    expect(isFullscreenKey(press("f", { altKey: true }))).toBe(false)
  })

  test("a held-down, composing or already handled press does nothing", () => {
    expect(isFullscreenKey(press("f", { repeat: true }))).toBe(false)
    expect(isFullscreenKey(press("f", { isComposing: true }))).toBe(false)
    expect(isFullscreenKey(press("f", { defaultPrevented: true }))).toBe(false)
  })

  test("is not taken from a form field", () => {
    expect(isFullscreenKey(press("f", { target: { tagName: "INPUT" } }))).toBe(false)
    expect(isFullscreenKey(press("f", { target: { tagName: "INPUT", type: "search" } }))).toBe(
      false
    )
    expect(isFullscreenKey(press("f", { target: { tagName: "TEXTAREA" } }))).toBe(false)
    expect(isFullscreenKey(press("f", { target: { tagName: "SELECT" } }))).toBe(false)
    expect(
      isFullscreenKey(press("f", { target: { tagName: "DIV", isContentEditable: true } }))
    ).toBe(false)
  })

  test("works on buttons and on inputs that take no typing", () => {
    expect(isFullscreenKey(press("f", { target: { tagName: "BUTTON" } }))).toBe(true)
    expect(isFullscreenKey(press("f", { target: { tagName: "INPUT", type: "checkbox" } }))).toBe(
      true
    )
    expect(isTypingTarget(null)).toBe(false)
  })
})

const idle: JackboxStatus = {
  state: "idle",
  pack: null,
  owner: null,
  youAreOwner: false,
  seated: false,
  seatsUsed: 0,
  cap: 6,
  canStart: true,
  canStop: false,
  canModerate: false,
  error: null,
  packs: ["pp3", "pp7"],
}

describe("a pick on its way", () => {
  test("shows the picked pack starting while the machine still says idle", () => {
    const shown = withPick(idle, "pp7")
    expect(shown?.state).toBe("starting")
    expect(shown?.pack).toBe("pp7")
    expect(shown?.canStart).toBe(false)
    expect(shown?.canStop).toBe(false)
  })

  test("gives way to the machine's own status once it has one", () => {
    const running: JackboxStatus = { ...idle, state: "running", pack: "pp3", canStop: true }
    expect(withPick(running, "pp7")).toBe(running)
    expect(withPick(idle, null)).toBe(idle)
    expect(withPick(null, "pp7")).toBeNull()
  })
})

describe("going full screen", () => {
  const realDocument = globalThis.document
  const realWindow = globalThis.window
  afterEach(() => {
    globalThis.document = realDocument
    globalThis.window = realWindow
  })

  const fakeDocument = (enabled: boolean) => {
    globalThis.document = { fullscreenEnabled: enabled, fullscreenElement: null } as never
  }
  const fakeWindow = (reduce: boolean) => {
    globalThis.window = { matchMedia: () => ({ matches: reduce }) } as never
  }

  test("asks the element, and swallows a refusal", async () => {
    fakeDocument(true)
    let asked = 0
    const el = {
      requestFullscreen: () => {
        asked++
        return Promise.reject(new Error("no gesture"))
      },
    } as unknown as HTMLElement
    enterFullscreen(el)
    await Promise.resolve()
    expect(asked).toBe(1)
  })

  test("does nothing where there is no element full screen (iPhone Safari)", () => {
    fakeDocument(false)
    let asked = 0
    const el = { requestFullscreen: () => Promise.resolve(asked++) } as unknown as HTMLElement
    enterFullscreen(el)
    enterFullscreen({} as HTMLElement)
    enterFullscreen(null)
    expect(asked).toBe(0)
  })

  test("is not done on a pick for anyone asking for reduced motion", () => {
    fakeDocument(true)
    fakeWindow(false)
    expect(autoFullscreenWanted()).toBe(true)
    fakeWindow(true)
    expect(autoFullscreenWanted()).toBe(false)
    fakeDocument(false)
    fakeWindow(false)
    expect(autoFullscreenWanted()).toBe(false)
  })
})
