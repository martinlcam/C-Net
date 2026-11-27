import { verifyToken } from "@cnet/core"
import type { Express, Request, Response } from "express"
import { extractToken } from "../middleware/auth.middleware"
import { getJob, jobFile } from "./jobs-store"

/** Streams a finished conversion to the user who asked for it. */
export function registerYtDownload(app: Express) {
  app.get("/utilities/yt-convert/:jobId/download", (req: Request, res: Response) => {
    let userId: string
    try {
      userId = verifyToken(extractToken(req) ?? "").id
    } catch {
      res.status(401).json({ message: "Unauthorized" })
      return
    }

    const job = getJob(String(req.params.jobId))
    if (job?.ownerId !== userId || job.status !== "completed") {
      res.status(404).json({ message: "File not found" })
      return
    }

    const title = (job.title ?? "").replace(/[\\/]/g, " ").trim() || "download"
    res.download(jobFile(job), `${title}.${job.format}`)
  })
}
