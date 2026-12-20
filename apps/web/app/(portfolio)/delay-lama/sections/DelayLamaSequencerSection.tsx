import { cell, Reveal, Sheet, SheetRails, SheetTitle } from "../../components/Sheet"
import { Sequencer } from "../components/Sequencer"

export function DelayLamaSequencerSection() {
  return (
    <Sheet id="sequencer" label="Sequencer" rows="lg:grid-rows-[96px_auto]">
      <SheetRails span="lg:row-span-2" art="ledger" />
      <SheetTitle id="sequencer" title="Sequencer" index="02" />
      <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-4 lg:row-start-2`}>
        <Reveal>
          <Sequencer />
        </Reveal>
      </div>
    </Sheet>
  )
}
