"use client"

import { type FormEvent, useState } from "react"
import { Spinner } from "@/components/Spinner"
import { Button } from "@/stories/button/button"
import type { BoardKind } from "../lib/boards"
import {
  FIRST_NAME_RE,
  INITIAL_RE,
  recordScore,
  sanitizeFirstName,
  sanitizeInitial,
} from "../lib/scores"

type RecordScoreFormProps = {
  boardKind: BoardKind
  pegsRemaining: number
  timeMs: number
  onRecorded: () => void
}

type Status = "idle" | "saving" | "done" | "error"

export function RecordScoreForm({
  boardKind,
  pegsRemaining,
  timeMs,
  onRecorded,
}: Readonly<RecordScoreFormProps>) {
  const [firstName, setFirstName] = useState("")
  const [initial, setInitial] = useState("")
  const [status, setStatus] = useState<Status>("idle")
  const [error, setError] = useState<string | null>(null)

  const valid = FIRST_NAME_RE.test(firstName) && INITIAL_RE.test(initial)
  const pegLabel = `${pegsRemaining} peg${pegsRemaining === 1 ? "" : "s"} left`

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid || status === "saving") return
    setStatus("saving")
    setError(null)
    try {
      await recordScore({ firstName, lastInitial: initial, boardKind, pegsRemaining, timeMs })
      setStatus("done")
      onRecorded()
    } catch (err) {
      setStatus("error")
      setError(err instanceof Error ? err.message : "Failed to save score")
    }
  }

  if (status === "done") {
    return (
      <div className="rounded-lg bg-gc-green/25 p-4">
        <p className="text-sm font-semibold text-gc-ink">Added to the leaderboard.</p>
        <p className="text-xs text-gc-ink-soft mt-1">{pegLabel} - nice.</p>
      </div>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-gc-surface-hover bg-gc-surface/60 p-5"
    >
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-gc-muted mb-3">
        Record your score - {pegLabel}
      </p>
      <div className="flex flex-col gap-3">
        <input
          value={firstName}
          onChange={(e) => setFirstName(sanitizeFirstName(e.target.value))}
          placeholder="First name"
          aria-label="First name (letters only)"
          autoComplete="off"
          inputMode="text"
          maxLength={20}
          className="rounded-lg border border-gc-surface-hover bg-gc-paper px-3 py-2 text-sm text-gc-ink outline-none transition-[border-color,box-shadow] duration-150 ease-snap focus:border-gc-ink focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"
        />
        <input
          value={initial}
          onChange={(e) => setInitial(sanitizeInitial(e.target.value))}
          placeholder="Last initial"
          aria-label="Last initial (one letter)"
          autoComplete="off"
          inputMode="text"
          maxLength={1}
          className="w-20 rounded-lg border border-gc-surface-hover bg-gc-paper px-3 py-2 text-sm uppercase text-gc-ink outline-none transition-[border-color,box-shadow] duration-150 ease-snap focus:border-gc-ink focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"
        />
        <Button
          type="submit"
          disabled={!valid || status === "saving"}
          className="h-auto w-full rounded-lg bg-gc-ink py-3 text-base font-medium text-gc-paper transition-colors duration-150 ease-snap hover:bg-gc-ink-soft disabled:opacity-40"
        >
          {status === "saving" ? (
            <span className="flex items-center justify-center gap-2.5">
              <Spinner name="saving" /> Saving
            </span>
          ) : (
            "Record score"
          )}
        </Button>
      </div>
      {error && <p className="text-xs text-accent-red-70 mt-2">{error}</p>}
    </form>
  )
}
