import { mkdirSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

export type YtFormat = "mp3" | "mp4"
export type YtQuality = "best" | "720" | "480"

export type YtJob = {
  id: string
  ownerId: string
  url: string
  title: string | null
  format: YtFormat
  quality: YtQuality
  status: "processing" | "completed" | "failed"
  progress: number
  error: string | null
  createdAt: string
}

export const DOWNLOAD_DIR = join(tmpdir(), "cnet-yt")
const MAX_JOBS = 20
const MAX_AGE_MS = 6 * 60 * 60 * 1000

// Jobs live in memory, so files left by an earlier process can never be served again.
rmSync(DOWNLOAD_DIR, { recursive: true, force: true })
mkdirSync(DOWNLOAD_DIR, { recursive: true })

const jobs = new Map<string, YtJob>()

export const getJob = (id: string) => jobs.get(id)
export const allJobs = () => [...jobs.values()]
export const jobFile = (job: YtJob) => join(DOWNLOAD_DIR, `${job.id}.${job.format}`)

/** The finished file and any partial downloads yt-dlp left beside it. */
export function removeJobFiles(id: string) {
  for (const name of readdirSync(DOWNLOAD_DIR)) {
    if (name.startsWith(id)) rmSync(join(DOWNLOAD_DIR, name), { force: true })
  }
}

/** Add a job, dropping settled ones that are stale or over the cap (oldest first). */
export function addJob(job: YtJob) {
  let excess = jobs.size + 1 - MAX_JOBS
  for (const old of jobs.values()) {
    if (old.status === "processing") continue
    const stale = Date.now() - new Date(old.createdAt).getTime() > MAX_AGE_MS
    if (!stale && excess <= 0) continue
    removeJobFiles(old.id)
    jobs.delete(old.id)
    excess -= 1
  }
  jobs.set(job.id, job)
}
