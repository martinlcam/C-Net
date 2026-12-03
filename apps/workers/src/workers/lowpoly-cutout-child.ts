// Removes the background from one photo: the image comes in on stdin and a PNG of the
// cut-out goes out on stdout. It runs as its own short-lived process because the library
// keeps hundreds of MB after each photo; exiting is the only way to give that memory back.

import { dirname } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { removeBackground } from "@imgly/background-removal-node"

// The library looks for its model under the *current directory's* node_modules unless told
// otherwise, so point it at where it is actually installed.
const dist = dirname(fileURLToPath(import.meta.resolve("@imgly/background-removal-node")))
const publicPath = `${pathToFileURL(dist).href}/`

async function readStdin(): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const c of process.stdin) chunks.push(c as Buffer)
  return Buffer.concat(chunks)
}

try {
  const type = process.argv[2] || "image/jpeg"
  const photo = await readStdin()
  const cutout = await removeBackground(new Blob([photo], { type }), {
    publicPath,
    output: { format: "image/png" },
  })
  process.stdout.write(Buffer.from(await cutout.arrayBuffer()))
} catch (err) {
  // one plain line for the worker to pass on, not a stack trace
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`)
  process.exit(1)
}
