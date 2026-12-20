/*
 * Bundles the Delay Lama AudioWorklet (TypeScript, with its imports) into one plain script under
 * public/, because audioWorklet.addModule needs a URL to a self-contained file. The output is
 * generated and git-ignored; `prebuild` and `predev` run this.
 */
import { join } from "node:path"

const root = join(import.meta.dir, "..")
const entry = join(root, "app/(portfolio)/delay-lama/lib/dsp/worklet.ts")
const outdir = join(root, "public/delay-lama")

const result = await Bun.build({
  entrypoints: [entry],
  outdir,
  naming: "monk-worklet.js",
  target: "browser",
  format: "esm",
  minify: true,
})

if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exit(1)
}
console.log("delay-lama: built public/delay-lama/monk-worklet.js")
