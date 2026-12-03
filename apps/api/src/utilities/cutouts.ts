// Low Poly Pets sends a photo here, a worker removes its background, and the browser
// collects the cut-out once. The photo and the result ride in the queue job itself, and the
// job is deleted as soon as the cut-out is collected (or after an hour if it never is).

import { randomUUID } from "node:crypto"
import { getLowpolyCutoutsQueue } from "@cnet/core"

export const MAX_PHOTO_BYTES = 15 * 1024 * 1024
const KEEP_SECONDS = 3600

export type CutoutJobData = { userId: string; contentType: string; image: string }
export type CutoutResult = { png: string }

export type CutoutStatus =
  | { state: "waiting"; ahead: number }
  | { state: "working" }
  | { state: "done"; png: string }
  | { state: "failed"; error: string }

export async function queueCutout(
  userId: string,
  contentType: string,
  image: Buffer
): Promise<string> {
  const id = randomUUID()
  const data: CutoutJobData = { userId, contentType, image: image.toString("base64") }
  await getLowpolyCutoutsQueue().add("cutout", data, {
    jobId: id,
    // a failed cut-out is reported, not retried: the person can just drop the photo again
    attempts: 1,
    removeOnComplete: { age: KEEP_SECONDS },
    removeOnFail: { age: KEEP_SECONDS },
  })
  return id
}

/**
 * Where a cut-out is. Null when there is no such job, or it belongs to someone else.
 * A finished or failed job is deleted once it has been reported.
 */
export async function cutoutStatus(userId: string, id: string): Promise<CutoutStatus | null> {
  const queue = getLowpolyCutoutsQueue()
  const job = await queue.getJob(id)
  if (!job || (job.data as CutoutJobData).userId !== userId) return null
  const state = await job.getState()
  if (state === "completed") {
    const png = (job.returnvalue as CutoutResult | null)?.png ?? ""
    await job.remove()
    return png ? { state: "done", png } : { state: "failed", error: "The worker sent back nothing" }
  }
  if (state === "failed") {
    const error = job.failedReason || "The background could not be removed"
    await job.remove()
    return { state: "failed", error }
  }
  if (state === "active") return { state: "working" }
  // waiting: everything being worked on plus the photos queued before this one
  const [waiting, active] = await Promise.all([
    queue.getJobs(["wait", "prioritized"], 0, -1, true),
    queue.getActiveCount(),
  ])
  const before = waiting.findIndex((j) => j.id === id)
  return { state: "waiting", ahead: Math.max(0, before) + active }
}
