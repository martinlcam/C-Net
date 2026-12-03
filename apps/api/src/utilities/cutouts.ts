// Low Poly Pets sends a photo here and a worker does one of two jobs on it: removes its
// background ("cutout") or finds the pet's eyes and nose ("face"). The browser collects the
// result once. The photo and the result ride in the queue job itself, and the job is deleted as
// soon as the result is collected (or after an hour if it never is).

import { randomUUID } from "node:crypto"
import { getLowpolyCutoutsQueue } from "@cnet/core"

export const MAX_PHOTO_BYTES = 15 * 1024 * 1024
const KEEP_SECONDS = 3600

type Kind = "cutout" | "face"
type JobData = { userId: string; contentType: string; image: string }
export type CutoutJobData = JobData

/** An [x, y] pair. Written as a plain list because the API spec generator can't express pairs. */
type Pt = number[]
/** What the worker's face finder returns; points are in pixels of the photo sent. */
export type FaceResult =
  | { found: false }
  | { found: true; score: number; box: number[]; leftEye: Pt; rightEye: Pt; nose: Pt }

type Waiting = { state: "waiting"; ahead: number } | { state: "working" }
type Failed = { state: "failed"; error: string }
export type CutoutStatus = Waiting | { state: "done"; png: string } | Failed
export type FaceStatus = Waiting | { state: "done"; face: FaceResult } | Failed

async function queueJob(kind: Kind, userId: string, contentType: string, image: Buffer) {
  const id = randomUUID()
  const data: JobData = { userId, contentType, image: image.toString("base64") }
  await getLowpolyCutoutsQueue().add(kind, data, {
    jobId: id,
    // a failed job is reported, not retried: the person can just try again
    attempts: 1,
    removeOnComplete: { age: KEEP_SECONDS },
    removeOnFail: { age: KEEP_SECONDS },
  })
  return id
}

/**
 * Where a job is. Null when there is no such job, it belongs to someone else, or it is the
 * other kind. A finished or failed job is deleted once it has been reported.
 */
async function jobStatus<T>(
  kind: Kind,
  userId: string,
  id: string,
  done: (result: unknown) => T | null,
  failedText: string
): Promise<Waiting | Failed | T | null> {
  const queue = getLowpolyCutoutsQueue()
  const job = await queue.getJob(id)
  if (!job || job.name !== kind || (job.data as JobData).userId !== userId) return null
  const state = await job.getState()
  if (state === "completed") {
    const result = done(job.returnvalue)
    await job.remove()
    return result ?? { state: "failed", error: "The worker sent back nothing" }
  }
  if (state === "failed") {
    const error = job.failedReason || failedText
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

export function queueCutout(userId: string, contentType: string, image: Buffer): Promise<string> {
  return queueJob("cutout", userId, contentType, image)
}

export function cutoutStatus(userId: string, id: string): Promise<CutoutStatus | null> {
  return jobStatus(
    "cutout",
    userId,
    id,
    (r) => {
      const png = (r as { png?: string } | null)?.png
      return png ? { state: "done" as const, png } : null
    },
    "The background could not be removed"
  )
}

export function queueFace(userId: string, contentType: string, image: Buffer): Promise<string> {
  return queueJob("face", userId, contentType, image)
}

export function faceStatus(userId: string, id: string): Promise<FaceStatus | null> {
  return jobStatus(
    "face",
    userId,
    id,
    (r) => {
      const face = (r as { face?: FaceResult } | null)?.face
      return face ? { state: "done" as const, face } : null
    },
    "The face could not be found"
  )
}
