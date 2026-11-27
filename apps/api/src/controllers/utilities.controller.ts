import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { Body, Controller, Get, Path, Post, Route, Security } from "tsoa"
import {
  allJobs,
  getJob,
  pruneOldJobs,
  setJob,
  type YtFormat,
  type YtJob,
  type YtQuality,
} from "../utilities/jobs-store"

const DOWNLOAD_DIR = process.env.YT_DOWNLOAD_DIR || "/tmp/cnet-yt-downloads"

interface YtConvertRequest {
  url: string
  format: YtFormat
  quality: YtQuality
}

type SafeJob = Omit<YtJob, "filePath">

function toSafe({ filePath: _, ...rest }: YtJob): SafeJob {
  return rest
}

function buildYtDlpArgs(job: YtJob, outputPath: string): string[] {
  const args = ["--no-playlist", "--no-warnings", "--progress", "--newline", "-o", outputPath]

  if (job.format === "mp3") {
    args.push("-x", "--audio-format", "mp3")
    if (job.quality === "best") args.push("--audio-quality", "0")
  } else {
    if (job.quality === "720") args.push("-f", "bestvideo[height<=720]+bestaudio/best[height<=720]")
    else if (job.quality === "480")
      args.push("-f", "bestvideo[height<=480]+bestaudio/best[height<=480]")
    else args.push("-f", "bestvideo+bestaudio/best")
    args.push("--merge-output-format", "mp4")
  }

  args.push(job.url)
  return args
}

function runYtDlp(job: YtJob) {
  mkdirSync(DOWNLOAD_DIR, { recursive: true })

  const ext = job.format === "mp3" ? "mp3" : "mp4"
  const outputPath = join(DOWNLOAD_DIR, `${job.id}.%(ext)s`)
  const finalPath = join(DOWNLOAD_DIR, `${job.id}.${ext}`)

  const titleProc = spawn("yt-dlp", ["--print", "title", "--no-download", job.url], {
    stdio: ["ignore", "pipe", "pipe"],
  })
  let titleOut = ""
  titleProc.stdout?.on("data", (d: Buffer) => {
    titleOut += d.toString()
  })
  titleProc.on("close", () => {
    const title = titleOut.trim()
    if (title) job.title = title
  })

  job.status = "processing"
  const args = buildYtDlpArgs(job, outputPath)
  const proc = spawn("yt-dlp", args, { stdio: ["ignore", "pipe", "pipe"] })

  proc.stdout?.on("data", (data: Buffer) => {
    const line = data.toString()
    const match = line.match(/(\d+(?:\.\d+)?)%/)
    if (match) job.progress = Math.round(Number.parseFloat(match[1]))
  })

  let stderr = ""
  proc.stderr?.on("data", (data: Buffer) => {
    stderr += data.toString()
  })

  proc.on("close", (code) => {
    if (code === 0) {
      const found =
        [finalPath, join(DOWNLOAD_DIR, `${job.id}.webm`)].find((p) => existsSync(p)) ?? finalPath
      job.status = "completed"
      job.progress = 100
      job.filePath = found
      job.downloadUrl = `/utilities/yt-convert/${job.id}/download`
    } else {
      job.status = "failed"
      job.error = stderr.trim().split("\n").pop() || `yt-dlp exited with code ${code}`
    }
  })

  proc.on("error", (err) => {
    job.status = "failed"
    job.error = err.message.includes("ENOENT")
      ? "yt-dlp is not installed on this server"
      : err.message
  })
}

@Route("utilities")
@Security("jwt")
export class UtilitiesController extends Controller {
  @Post("yt-convert")
  public async submitConvert(@Body() body: YtConvertRequest): Promise<SafeJob> {
    const allowedFormats: YtFormat[] = ["mp3", "mp4"]
    const allowedQualities: YtQuality[] = ["best", "720", "480", "audio-only"]

    if (!body.url || typeof body.url !== "string") {
      this.setStatus(400)
      return { error: "URL is required" } as never
    }
    if (!allowedFormats.includes(body.format)) {
      this.setStatus(400)
      return { error: "Format must be mp3 or mp4" } as never
    }
    if (!allowedQualities.includes(body.quality)) {
      this.setStatus(400)
      return { error: "Invalid quality setting" } as never
    }

    pruneOldJobs()

    const job: YtJob = {
      id: randomUUID(),
      url: body.url,
      title: null,
      format: body.format,
      quality: body.quality,
      status: "queued",
      progress: 0,
      error: null,
      downloadUrl: null,
      filePath: null,
      createdAt: new Date().toISOString(),
    }

    setJob(job)
    runYtDlp(job)

    return toSafe(job)
  }

  @Get("yt-convert")
  public async listJobs(): Promise<{ jobs: SafeJob[] }> {
    const sorted = allJobs()
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(toSafe)
    return { jobs: sorted }
  }

  @Get("yt-convert/{jobId}")
  public async getYtJobStatus(@Path() jobId: string): Promise<SafeJob> {
    const job = getJob(jobId)
    if (!job) {
      this.setStatus(404)
      return { error: "Job not found" } as never
    }
    return toSafe(job)
  }
}
