"use client"

import type { DelayLama } from "../lib/use-delay-lama"
import { buttonLine } from "./SynthControls"

/*
 * Shown when the worklet did not answer the page's hello with its version: the browser is running
 * an older audio engine than the page (a cached copy from before a deploy), which would play the
 * monk without the kick, bass or reverb. A reload fetches the current one.
 */
export function EngineNotice({ lama }: Readonly<{ lama: DelayLama }>) {
  if (lama.engine !== "stale") return null
  return (
    <output
      data-testid="lama-engine-stale"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-gc-heat-3 px-3.5 py-2.5 text-gc-ink text-sm"
    >
      <span className="flex-1">
        The audio engine is out of date, so some sounds may be missing. Reload the page to update
        it.
      </span>
      <button type="button" className={buttonLine} onClick={() => window.location.reload()}>
        Reload
      </button>
    </output>
  )
}
