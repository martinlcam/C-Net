// Finds the pet's face in one photo: the image comes in on stdin and the result goes out on
// stdout as JSON. It runs as its own short-lived process, like the background remover, so the
// model's memory is handed back as soon as the photo is done.

import { InferenceSession } from "onnxruntime-node"
import { detectFace, MODEL_PATH } from "./pet-face"

async function readStdin(): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const c of process.stdin) chunks.push(c as Buffer)
  return Buffer.concat(chunks)
}

try {
  const [photo, session] = await Promise.all([readStdin(), InferenceSession.create(MODEL_PATH)])
  process.stdout.write(JSON.stringify(await detectFace(session, photo)))
} catch (err) {
  // one plain line for the worker to pass on, not a stack trace
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`)
  process.exit(1)
}
