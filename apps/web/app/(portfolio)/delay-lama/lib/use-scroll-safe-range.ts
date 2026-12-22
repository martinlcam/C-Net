"use client"

import { type ChangeEvent, type PointerEvent as ReactPointerEvent, useMemo, useRef } from "react"
import { RangeTouchGate } from "@/lib/delay-lama/gestures"

/*
 * The handlers of a range input that a swipe scrolling the page must not move (RangeTouchGate
 * says how): spread them over the input in place of its onChange.
 */
export function useScrollSafeRange(onValue: (value: number) => void) {
  const gate = useMemo(() => new RangeTouchGate(), [])
  const onValueRef = useRef(onValue)
  onValueRef.current = onValue
  return useMemo(() => {
    const set = (v: number | null) => {
      if (v !== null) onValueRef.current(v)
    }
    return {
      onPointerDown: (e: ReactPointerEvent) => gate.down(e.pointerType, e.clientX, e.clientY),
      onPointerMove: (e: ReactPointerEvent) => set(gate.move(e.clientX, e.clientY)),
      onPointerUp: () => set(gate.up()),
      onPointerCancel: () => gate.cancel(),
      onTouchEnd: () => gate.end(),
      onTouchCancel: () => gate.end(),
      onChange: (e: ChangeEvent<HTMLInputElement>) => set(gate.change(Number(e.target.value))),
    }
  }, [gate])
}
