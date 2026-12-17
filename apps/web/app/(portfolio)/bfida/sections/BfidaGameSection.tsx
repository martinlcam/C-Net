"use client"

import { useEffect, useState } from "react"
import { Button } from "@/stories/button/button"
import { RaggedP } from "../../components/RaggedP"
import { caption, cell, Reveal, Sheet, SheetRails, SheetTitle, Swap } from "../../components/Sheet"
import { BoardToggle } from "../components/BoardToggle"
import { PegBoard } from "../components/PegBoard"
import { RecordScoreForm } from "../components/RecordScoreForm"
import type { BoardKind, Position } from "../lib/boards"
import {
  applyJump,
  findJump,
  isStuck,
  pegsRemaining,
  positionsEqual,
  startingBoard,
} from "../lib/move-logic"
import { formatTime } from "../lib/scores"

type BfidaGameSectionProps = {
  /** Called after a score is successfully recorded, so the leaderboard can refresh. */
  onScoreRecorded?: () => void
}

export function BfidaGameSection({ onScoreRecorded }: Readonly<BfidaGameSectionProps>) {
  const [kind, setKind] = useState<BoardKind>("european")
  const [board, setBoard] = useState(() => startingBoard("european"))
  const [selected, setSelected] = useState<Position | null>(null)
  const [startAt, setStartAt] = useState<number | null>(null)
  const [endAt, setEndAt] = useState<number | null>(null)
  const [, setTick] = useState(0)

  const pegs = pegsRemaining(board)
  const stuck = isStuck(board)
  const won = pegs === 1
  const startingPegs = kind === "english" ? 32 : 36

  // Tick the live timer while a game is in progress (started, not yet ended).
  useEffect(() => {
    if (startAt === null || endAt !== null) return
    const id = setInterval(() => setTick((t) => t + 1), 250)
    return () => clearInterval(id)
  }, [startAt, endAt])

  // Live elapsed for display; the recorded time freezes at the last move.
  const elapsedMs = startAt === null ? 0 : (endAt ?? Date.now()) - startAt
  const timeMs = startAt !== null && endAt !== null ? endAt - startAt : 0

  const handleSwitch = (next: BoardKind) => {
    setKind(next)
    setBoard(startingBoard(next))
    setSelected(null)
    setStartAt(null)
    setEndAt(null)
  }

  const handleReset = () => {
    setBoard(startingBoard(kind))
    setSelected(null)
    setStartAt(null)
    setEndAt(null)
  }

  const handleClick = (pos: Position) => {
    const cell = board.cells[pos[0]]?.[pos[1]]
    if (cell === undefined || cell === "off") return

    if (selected === null) {
      if (cell === "peg") setSelected(pos)
      return
    }

    if (positionsEqual(selected, pos)) {
      setSelected(null)
      return
    }

    if (cell === "peg") {
      setSelected(pos)
      return
    }

    const jump = findJump(board, selected, pos)
    if (!jump) {
      setSelected(null)
      return
    }
    const now = Date.now()
    const nextBoard = applyJump(board, jump)
    setBoard(nextBoard)
    setSelected(null)
    if (startAt === null) setStartAt(now)
    if (isStuck(nextBoard)) setEndAt(now)
  }

  return (
    <Sheet id="play" rows="lg:grid-rows-[96px_auto]">
      <SheetRails span="lg:row-span-2" art="notch" />
      <SheetTitle id="play" title="Play it" />
      <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-4 lg:row-start-2`}>
        <Reveal>
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-8">
            <div>
              <RaggedP name="BFIDA game how-to" className="text-gc-ink-soft max-w-xl">
                Click a marble to select it, then click an empty hole two cells away to jump. The
                jumped-over marble is removed. Try to leave just one.
              </RaggedP>
            </div>
            <BoardToggle value={kind} onChange={handleSwitch} />
          </div>

          <div className="grid md:grid-cols-[1fr_minmax(220px,280px)] gap-8 md:gap-12 items-start">
            <div className="flex flex-col gap-4">
              <div className="rounded-lg border border-gc-surface-hover bg-gc-surface/60 p-4 sm:p-6 md:p-8">
                <PegBoard
                  board={board}
                  mode="play"
                  selected={selected}
                  onCellClick={handleClick}
                  className="max-w-md mx-auto"
                />
              </div>

              {stuck && (
                <RecordScoreForm
                  key={startAt ?? "new"}
                  boardKind={kind}
                  pegsRemaining={pegs}
                  timeMs={timeMs}
                  onRecorded={() => onScoreRecorded?.()}
                />
              )}
            </div>

            <div className="flex flex-col gap-4">
              <div className="rounded-lg border border-gc-surface-hover bg-gc-surface/60 p-5">
                <p className={`${caption} mb-2`}>Pegs remaining</p>
                <p className="text-5xl font-bold font-mono leading-none mb-1">
                  <Swap id={String(pegs)}>{pegs}</Swap>
                </p>
                <p className="text-xs text-gc-faint">started with {startingPegs}</p>
              </div>
              <div className="rounded-lg border border-gc-surface-hover bg-gc-surface/60 p-5">
                <p className={`${caption} mb-2`}>Time</p>
                <p className="text-3xl font-bold font-mono leading-none tabular-nums">
                  {formatTime(elapsedMs)}
                </p>
              </div>

              <Button
                onClick={handleReset}
                variant="outline"
                className="h-auto w-full rounded-lg border-gc-surface-hover py-3 text-base font-medium text-gc-ink transition-[border-color] duration-150 ease-snap hover:border-gc-ink hover:bg-gc-paper"
              >
                Reset board
              </Button>

              {won && (
                <div className="rounded-lg bg-gc-green/25 p-4">
                  <p className="text-sm font-semibold text-gc-ink">1 peg remaining - optimal!</p>
                  <p className="text-xs text-gc-ink-soft mt-1">
                    You matched the minimum. Try the other board.
                  </p>
                </div>
              )}

              {stuck && !won && (
                <div className="rounded-lg bg-gc-surface p-4">
                  <p className="text-sm font-semibold text-gc-ink">
                    No more moves - {pegs} pegs left.
                  </p>
                  <p className="text-xs text-gc-ink-soft mt-1">
                    Reset and try a different opening.
                  </p>
                </div>
              )}

              {kind === "european" && (
                <RaggedP
                  name="BFIDA European board note"
                  className="text-xs text-gc-faint leading-relaxed"
                >
                  Heads up: the 37-hole European board has{" "}
                  <span className="text-gc-ink font-medium">no single-peg solution</span> from a
                  center-empty start - it's a known parity result, not a bug. The best you can do
                  from here is two pegs.
                </RaggedP>
              )}
            </div>
          </div>
        </Reveal>
      </div>
    </Sheet>
  )
}
