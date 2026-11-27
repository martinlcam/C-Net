import { existsSync, unlinkSync } from "node:fs"

export type YtFormat = "mp3" | "mp4"
export type YtQuality = "best" | "720" | "480" | "audio-only"

export type YtJob = {
  id: string
  url: string
  title: string | null
  format: YtFormat
  quality: YtQuality
  status: "queued" | "processing" | "completed" | "failed"
  progress: number
  error: string | null
  downloadUrl: string | null
  filePath: string | null
  createdAt: string
}

const MAX_JOBS = 50
const jobs = new Map<string, YtJob>()

export function getJob(id: string): YtJob | undefined {
  return jobs.get(id)
}

export function setJob(job: YtJob) {
  jobs.set(job.id, job)
}

export function allJobs(): YtJob[] {
  return [...jobs.values()]
}

export function pruneOldJobs() {
  if (jobs.size <= MAX_JOBS) return
  const sorted = [...jobs.entries()].sort(
    (a, b) => new Date(a[1].createdAt).getTime() - new Date(b[1].createdAt).getTime()
  )
  while (sorted.length > MAX_JOBS) {
    const [id, job] = sorted.shift()!
    if (job.filePath && existsSync(job.filePath)) {
      try {
        unlinkSync(job.filePath)
      } catch {}
    }
    jobs.delete(id)
  }
}
