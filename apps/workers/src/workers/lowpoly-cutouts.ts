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

type ChildTask = { path: string; timeoutMs: number; slow: string }

// each child sits next to this file: .ts when run from source, .js once built
const childPath = (name: string) =>
  fileURLToPath(
    new URL(`./${name}${import.meta.url.endsWith(".ts") ? ".ts" : ".js"}`, import.meta.url)
  )

const CUTOUT: ChildTask = {
  path: childPath("lowpoly-cutout-child"),
  timeoutMs: 90_000,
  slow: "Removing the background took too long",
}
const FACE: ChildTask = {
  path: childPath("lowpoly-face-child"),
  timeoutMs: 30_000,
  slow: "Finding the face took too long",
}

/** Run one job in its own process, with the photo on stdin; resolves with what it printed. */
function runChild(task: ChildTask, photo: Buffer, contentType: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [task.path, contentType], {
      stdio: ["pipe", "pipe", "pipe"],
    })
    const out: Buffer[] = []
    let err = ""
    const timer = setTimeout(() => {
      child.kill("SIGKILL")
      reject(new Error(task.slow))
    }, task.timeoutMs)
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
      const printed = Buffer.concat(out)
      if (code === 0 && printed.length > 0) resolve(printed)
      else {
        const last = err.trim().split("\n").at(-1) || `the helper process stopped (${code})`
        reject(new Error(last))
      }
    })
    child.stdin.end(photo)
  })
}

/* Low Poly Pets: removes a photo's background ("cutout" jobs) or finds the pet's eyes and nose
   ("face" jobs), one photo at a time. */
export function createLowpolyCutoutsWorker(): Worker {
  const worker = new Worker<CutoutJobData>(
    QUEUE_NAMES.LOWPOLY_CUTOUTS,
    async (job: Job<CutoutJobData>) => {
      const photo = Buffer.from(job.data.image, "base64")
      if (job.name === "face") {
        const printed = await runChild(FACE, photo, job.data.contentType)
        return { face: JSON.parse(printed.toString("utf8")) }
      }
      const png = await runChild(CUTOUT, photo, job.data.contentType)
      return { png: png.toString("base64") }
    },
    {
      connection: getRedisConnectionOptions(),
      // the box has two cores; one photo at a time leaves the other for everything else
      concurrency: 1,
    }
  )

  worker.on("failed", (job, err) => {
    console.error(`Low Poly Pets ${job?.name} job ${job?.id} failed:`, err.message)
  })

  return worker
}
