"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/stories/button/button"
import { RaggedP } from "../../components/RaggedP"
import { caption, cell, Reveal, Sheet, SheetRails, SheetTitle, Swap } from "../../components/Sheet"
import { AlgorithmStats } from "../components/AlgorithmStats"
import { BoardToggle } from "../components/BoardToggle"
import { PegBoard } from "../components/PegBoard"
import { PseudocodePanel } from "../components/PseudocodePanel"
import { buildTrace } from "../lib/algorithm-trace"
import { type Board, type BoardKind, type Cell, makeBoard } from "../lib/boards"
import { applyJump } from "../lib/move-logic"
import { SOLUTIONS } from "../lib/solutions"

function buildInitialBoard(kind: BoardKind): Board {
  const sol = SOLUTIONS[kind]
  const board = makeBoard(kind)
  if (sol.emptyAt[0] === 3 && sol.emptyAt[1] === 3) return board
  // Move the empty hole from (3,3) to sol.emptyAt
  const next: Cell[][] = board.cells.map((row) => row.slice())
  if (next[3]) (next[3] as Cell[])[3] = "peg"
  const [er, ec] = sol.emptyAt
  if (next[er]) (next[er] as Cell[])[ec] = "hole"
  return { ...board, cells: next }
}

const TICK_MS = 650

export function BfidaSolverSection() {
  const [kind, setKind] = useState<BoardKind>("english")
  const [stepIdx, setStepIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)

  const solution = SOLUTIONS[kind]
  const trace = useMemo(() => buildTrace(kind), [kind])
  const totalSteps = trace.length

  // Derive board state up to current step index by replaying jumps 0..currentJump.
  const board = useMemo(() => {
    let b = buildInitialBoard(kind)
    const upTo = stepIdx
    for (let i = 0; i <= upTo && i < trace.length; i++) {
      const step = trace[i]
      if (step && step.jumpIndex !== null) {
        const j = solution.jumps[step.jumpIndex]
        if (j) b = applyJump(b, j)
      }
    }
    return b
  }, [kind, stepIdx, trace, solution])

  const currentStep = trace[Math.min(stepIdx, totalSteps - 1)]
  const upcomingJump =
    currentStep && currentStep.jumpIndex !== null
      ? (solution.jumps[currentStep.jumpIndex] ?? null)
      : null

  useEffect(() => {
    if (!playing) return
    if (stepIdx >= totalSteps - 1) {
      setPlaying(false)
      return
    }
    const id = setTimeout(() => setStepIdx((i) => Math.min(i + 1, totalSteps - 1)), TICK_MS / speed)
    return () => clearTimeout(id)
  }, [playing, stepIdx, totalSteps, speed])

  const handleSwitch = (next: BoardKind) => {
    setKind(next)
    setStepIdx(0)
    setPlaying(false)
  }

  const handlePlayPause = () => {
    if (stepIdx >= totalSteps - 1) {
      setStepIdx(0)
      setPlaying(true)
    } else {
      setPlaying((p) => !p)
    }
  }

  const handleStep = (delta: number) => {
    setPlaying(false)
    setStepIdx((i) => Math.max(0, Math.min(totalSteps - 1, i + delta)))
  }

  const handleReset = () => {
    setPlaying(false)
    setStepIdx(0)
  }

  if (!currentStep) return null

  const isFinalStep = stepIdx === totalSteps - 1
  const jumpDisplay = currentStep.jumpIndex !== null ? currentStep.jumpIndex + 1 : "—"

  return (
    <Sheet id="solver" rows="lg:grid-rows-[96px_auto]">
      <SheetRails span="lg:row-span-2" art="signal" />
      <SheetTitle id="solver" title="Watch the algorithm" />
      <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-4 lg:row-start-2`}>
        <Reveal>
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6 mb-4">
            <div className="min-w-0">
              <RaggedP name="BFIDA solver intro" className="text-gc-ink-soft max-w-2xl">
                Step through a canonical optimal solution. The pseudocode panel lights up the lines
                of <em>Bidirectional BFIDA*</em> that drive each decision.
              </RaggedP>
            </div>
            <div className="shrink-0">
              <BoardToggle value={kind} onChange={handleSwitch} />
            </div>
          </div>

          {/* keyed by board: the words change with it, and good-rag must set the new ones afresh */}
          <RaggedP
            key={kind}
            name={`BFIDA solver note, ${kind}`}
            className="text-xs text-gc-faint mb-8 max-w-2xl"
          >
            Visualization driven by a published optimal solution
            {kind === "english"
              ? " (Bergholt 1912, 31 jumps)."
              : " (35 jumps; the 37-hole European board has no center-to-center single-peg solution, so we demo a solvable variant)."}{" "}
            Full BFIDA* on these boards won't run in a browser.
          </RaggedP>

          <div className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            <div className="lg:col-span-7 min-w-0 flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  onClick={handlePlayPause}
                  className="h-auto min-w-20 rounded-lg bg-gc-ink px-5 py-2 text-sm font-medium text-gc-paper transition-colors duration-150 ease-snap hover:bg-gc-ink-soft"
                >
                  <Swap id={playing ? "pause" : isFinalStep ? "replay" : "play"}>
                    {playing ? "Pause" : isFinalStep ? "Replay" : "Play"}
                  </Swap>
                </Button>
                <Button
                  onClick={() => handleStep(-1)}
                  variant="outline"
                  className="h-auto rounded-lg border-gc-surface-hover px-4 py-2 text-sm font-medium text-gc-ink transition-[border-color,background-color] duration-150 ease-snap hover:border-gc-ink hover:bg-gc-paper"
                >
                  ‹ Step
                </Button>
                <Button
                  onClick={() => handleStep(1)}
                  variant="outline"
                  className="h-auto rounded-lg border-gc-surface-hover px-4 py-2 text-sm font-medium text-gc-ink transition-[border-color,background-color] duration-150 ease-snap hover:border-gc-ink hover:bg-gc-paper"
                >
                  Step ›
                </Button>
                <Button
                  onClick={handleReset}
                  variant="outline"
                  className="h-auto rounded-lg border-gc-surface-hover px-4 py-2 text-sm font-medium text-gc-ink transition-[border-color,background-color] duration-150 ease-snap hover:border-gc-ink hover:bg-gc-paper"
                >
                  Reset
                </Button>
                <div className="flex items-center gap-2 text-xs text-gc-ink-soft w-full sm:w-auto sm:ml-auto">
                  <span className="shrink-0">Speed</span>
                  <input
                    type="range"
                    min={0.5}
                    max={4}
                    step={0.25}
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    className="accent-black flex-1 sm:flex-none sm:w-32 min-w-0"
                    aria-label="Playback speed"
                  />
                  <span className="font-mono w-10 text-right shrink-0">{speed.toFixed(2)}x</span>
                </div>
              </div>

              <div className="rounded-lg border border-gc-surface-hover bg-gc-surface/60 p-4 sm:p-6 md:p-8">
                <PegBoard
                  board={board}
                  mode="replay"
                  emphasizeFrom={upcomingJump?.from ?? null}
                  emphasizeTo={upcomingJump?.to ?? null}
                  className="max-w-md mx-auto"
                />
              </div>

              <div className="flex items-center justify-between text-xs tabular-nums text-gc-faint px-1">
                <span>
                  Step {stepIdx + 1} / {totalSteps}
                </span>
                <span>
                  Jump {jumpDisplay} / {solution.jumps.length}
                </span>
              </div>

              <div className="rounded-lg border border-gc-surface-hover bg-gc-surface/60 p-4">
                <p className={`${caption} mb-2`}>Considered jumps</p>
                <div className="flex flex-wrap gap-2">
                  {(currentStep.alternatives ?? []).map((alt, i) => {
                    const label = `(${alt.from[0]},${alt.from[1]}) → (${alt.to[0]},${alt.to[1]})`
                    return (
                      <span
                        key={`${alt.from[0]}-${alt.from[1]}-${alt.to[0]}-${alt.to[1]}-${i}`}
                        className={`font-mono text-xs px-2.5 py-1 rounded-full transition-colors duration-150 ease-snap ${
                          alt.pruned
                            ? "bg-gc-surface-hover text-gc-faint line-through"
                            : "bg-gc-violet/40 text-gc-ink font-medium"
                        }`}
                      >
                        {label}
                      </span>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 min-w-0 flex flex-col gap-4">
              <PseudocodePanel highlight={currentStep.highlight} />
              <AlgorithmStats stats={currentStep.stats} />
            </div>
          </div>
        </Reveal>
      </div>
    </Sheet>
  )
}
