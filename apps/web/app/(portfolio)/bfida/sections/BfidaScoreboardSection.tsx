import { cell, Sheet, SheetRails, SheetTitle } from "../../components/Sheet"
import { Scoreboard } from "../components/Scoreboard"

type BfidaScoreboardSectionProps = {
  /** Bump to re-fetch after a new score is recorded. */
  refreshKey: number
}

export function BfidaScoreboardSection({ refreshKey }: Readonly<BfidaScoreboardSectionProps>) {
  return (
    <Sheet id="leaderboard" rows="lg:grid-rows-[96px_auto]">
      <SheetRails span="lg:row-span-2" art="ledger" />
      <SheetTitle id="leaderboard" title="Leaderboard" />
      {/* no horizontal padding here, so the row underlines reach both column lines */}
      <div className={`${cell} py-8 lg:col-start-2 lg:col-span-4 lg:row-start-2`}>
        <Scoreboard refreshKey={refreshKey} />
      </div>
    </Sheet>
  )
}
