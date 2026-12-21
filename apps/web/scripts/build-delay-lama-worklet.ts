/*
 * Bundles the Delay Lama AudioWorklet (lib/delay-lama/worklet.ts and the MonkSynth port it
 * imports) into one script in public/, which audioWorklet.addModule loads. Run before dev and
 * build; the output is not committed. next.config.js hashes the file it writes, and the page loads
 * it at that hash (?v=), so a deploy that changes the worklet changes its URL.
 */

import { dirname, join } from "node:path"

const root = join(dirname(new URL(import.meta.url).pathname), "..")
export const WORKLET_ENTRY = join(root, "lib/delay-lama/worklet.ts")
export const WORKLET_OUT_DIR = join(root, "public/delay-lama")
export const WORKLET_OUT_NAME = "monksynth-worklet.js"

export async function buildWorklet(outdir = WORKLET_OUT_DIR): Promise<string> {
  const result = await Bun.build({
    entrypoints: [WORKLET_ENTRY],
    outdir,
    naming: WORKLET_OUT_NAME,
    target: "browser",
    format: "esm",
    minify: true,
  })
  if (!result.success) {
    for (const log of result.logs) console.error(log)
    throw new Error("delay-lama worklet build failed")
  }
  return join(outdir, WORKLET_OUT_NAME)
}

if (import.meta.main) {
  const out = await buildWorklet()
  console.log(`delay-lama worklet: ${out}`)
}
