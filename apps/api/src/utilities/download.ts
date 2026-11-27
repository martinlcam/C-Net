import { createReadStream, existsSync, statSync } from "node:fs"
import { basename, extname } from "node:path"
import { verifyToken } from "@cnet/core"
import type { Express, Request, Response } from "express"
import { extractToken } from "../middleware/auth.middleware"
import { getJob } from "./jobs-store"

export function registerYtDownload(app: Express) {
  app.get("/utilities/yt-convert/:jobId/download", (req: Request, res: Response) => {
    const token = extractToken(req)
    if (!token) {
      res.status(401).json({ message: "Unauthorized" })
      return
    }
    try {
      verifyToken(token)
    } catch {
      res.status(401).json({ message: "Invalid token" })
      return
    }

    const job = getJob(String(req.params.jobId))
    if (!job || job.status !== "completed" || !job.filePath) {
      res.status(404).json({ message: "File not found" })
      return
    }

    if (!existsSync(job.filePath)) {
      res.status(410).json({ message: "File has been cleaned up" })
      return
    }

    const stat = statSync(job.filePath)
    const ext = extname(job.filePath)
    const filename = job.title
      ? `${job.title.replace(/[^\w\s.-]/g, "").trim()}${ext}`
      : basename(job.filePath)

    const contentType = ext === ".mp3" ? "audio/mpeg" : "video/mp4"

    res.setHeader("Content-Type", contentType)
    res.setHeader("Content-Length", stat.size)
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(filename)}"`)

    createReadStream(job.filePath).pipe(res)
  })
}
