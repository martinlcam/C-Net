import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import { getRedisConnectionOptions, QUEUE_NAMES } from "@cnet/core"
import { type Job, Worker } from "bullmq"

interface CutoutJobData {
  userId: string
  contentType: string
  /** The photo, base64. */
  image: string
}

const TIMEOUT_MS = 90_000
// the child sits next to this file: .ts when run from source, .js once built
const CHILD = fileURLToPath(
  new URL(
    `./lowpoly-cutout-child${import.meta.url.endsWith(".ts") ? ".ts" : ".js"}`,
    import.meta.url
  )
)

/** Run the cut-out in its own process; resolves with the PNG bytes. */
function cutOut(photo: Buffer, contentType: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CHILD, contentType], {
      stdio: ["pipe", "pipe", "pipe"],
    })
    const out: Buffer[] = []
    let err = ""
    const timer = setTimeout(() => {
      child.kill("SIGKILL")
      reject(new Error("Removing the background took too long"))
    }, TIMEOUT_MS)
    child.stdout.on("data", (c: Buffer) => out.push(c))
    child.stderr.on("data", (c: Buffer) => {
      err = (err + c.toString()).slice(-2000)
    })
    child.on("error", (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.on("close", (code) => {
      clearTimeout(timer)
      const png = Buffer.concat(out)
      if (code === 0 && png.length > 0) resolve(png)
      else {
        const last = err.trim().split("\n").at(-1) || `the cut-out process stopped (${code})`
        reject(new Error(last))
      }
    })
    child.stdin.end(photo)
  })
}

/* Low Poly Pets: removes the background from one photo per job, one photo at a time. */
export function createLowpolyCutoutsWorker(): Worker {
  const worker = new Worker<CutoutJobData>(
    QUEUE_NAMES.LOWPOLY_CUTOUTS,
    async (job: Job<CutoutJobData>) => {
      const png = await cutOut(Buffer.from(job.data.image, "base64"), job.data.contentType)
      return { png: png.toString("base64") }
    },
    {
      connection: getRedisConnectionOptions(),
      // the box has two cores; one photo at a time leaves the other for everything else
      concurrency: 1,
    }
  )

  worker.on("failed", (job, err) => {
    console.error(`Low Poly Pets cut-out ${job?.id} failed:`, err.message)
  })

  return worker
}
