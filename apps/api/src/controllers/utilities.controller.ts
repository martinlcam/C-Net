import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { createInterface } from "node:readline"
import type { Request as ExpressRequest } from "express"
import { Body, Controller, Get, Path, Post, Request, Route, Security } from "tsoa"
import { HttpError } from "../middleware/error.middleware"
import {
  type CutoutStatus,
  cutoutStatus,
  type FaceStatus,
  faceStatus,
  MAX_PHOTO_BYTES,
  queueCutout,
  queueFace,
} from "../utilities/cutouts"
import {
  addJob,
  allJobs,
  DOWNLOAD_DIR,
  jobFile,
  removeJobFiles,
  type YtFormat,
  type YtJob,
  type YtQuality,
} from "../utilities/jobs-store"
import { actorFrom } from "../vault/access"

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
])
// An absolute path, so a writable directory on PATH can never stand in for the real binary.
// The default is where the runbook installs it.
const YT_DLP = process.env.YT_DLP_PATH || "/usr/local/bin/yt-dlp"
const MAX_RUNNING = 3
const TIMEOUT_MS = 30 * 60 * 1000

interface YtConvertRequest {
  url: string
  format: YtFormat
  quality: YtQuality
}

type YtJobDTO = Omit<YtJob, "ownerId">

function toDTO({ ownerId: _, ...job }: YtJob): YtJobDTO {
  return job
}

// yt-dlp will fetch any URL it is handed, so anything but YouTube would let a signed-in user
// make this box request hosts on its own network.
function youtubeUrl(raw: string): string {
  const url = URL.parse(raw)
  if (url?.protocol !== "https:" || !YOUTUBE_HOSTS.has(url.hostname)) {
    throw new HttpError(400, "Only YouTube links can be converted")
  }
  return url.href
}

function ytDlpArgs(job: YtJob): string[] {
  const format =
    job.format === "mp3"
      ? [
          "-x",
          "--audio-format",
          "mp3",
          "--audio-quality",
          "0",
          // Title, artist and cover go into the file, so a music player shows them. The
          // thumbnail is cropped to its centre square: players expect square cover art.
          "--embed-metadata",
          "--embed-thumbnail",
          "--convert-thumbnails",
          "jpg",
          "--ppa",
          `ThumbnailsConvertor+ffmpeg_o:-c:v mjpeg -vf crop="'min(iw,ih)':'min(iw,ih)'"`,
        ]
      : [
          "-S",
          job.quality === "best" ? "ext:mp4:m4a" : `res:${job.quality},ext:mp4:m4a`,
          "--remux-video",
          "mp4",
        ]
  return [
    "--no-playlist",
    "--no-warnings",
    "--progress",
    "--newline",
    "--print",
    "before_dl:title",
    "--max-filesize",
    "2G",
    "-o",
    join(DOWNLOAD_DIR, `${job.id}.%(ext)s`),
    ...format,
    "--",
    job.url,
  ]
}

function runYtDlp(job: YtJob) {
  const proc = spawn(YT_DLP, ytDlpArgs(job), {
    stdio: ["ignore", "pipe", "pipe"],
    timeout: TIMEOUT_MS,
  })

  // "error" (could not start) and "close" can both fire; only the first one counts.
  const settle = (error: string | null) => {
    if (job.status !== "processing") return
    const failure = error ?? (existsSync(jobFile(job)) ? null : "Nothing was downloaded")
    if (failure) removeJobFiles(job.id)
    job.status = failure ? "failed" : "completed"
    job.error = failure
    if (!failure) job.progress = 100
  }

  createInterface(proc.stdout).on("line", (line) => {
    const percent = line.match(/^\[download\]\s+([\d.]+)%/)
    if (percent) job.progress = Math.round(Number(percent[1]))
    else if (!job.title && line && !line.startsWith("[")) job.title = line
  })

  let lastError = ""
  createInterface(proc.stderr).on("line", (line) => {
    if (line.trim()) lastError = line.trim()
  })

  proc.on("error", (err: NodeJS.ErrnoException) =>
    settle(err.code === "ENOENT" ? `yt-dlp was not found at ${YT_DLP}` : err.message)
  )
  proc.on("close", (code) =>
    settle(code === 0 ? null : lastError || `yt-dlp stopped with code ${code}`)
  )
}

/** Read a raw request body, refusing it once it passes `max` bytes. */
async function readPhoto(req: ExpressRequest, max: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const c of req) {
    total += (c as Buffer).length
    // keep draining a body that is too big, so the client still gets an answer
    if (total > max) chunks.length = 0
    else chunks.push(c as Buffer)
  }
  if (total > max) throw new HttpError(413, `Photos can be at most ${max / 1024 / 1024} MB`)
  return Buffer.concat(chunks)
}

@Route("utilities")
@Security("jwt")
export class UtilitiesController extends Controller {
  @Post("yt-convert")
  public async submitConvert(
    @Request() req: ExpressRequest,
    @Body() body: YtConvertRequest
  ): Promise<YtJobDTO> {
    const actor = actorFrom(req)
    const url = youtubeUrl(body.url)
    if (allJobs().filter((j) => j.status === "processing").length >= MAX_RUNNING) {
      throw new HttpError(429, "Three conversions are already running; try again in a minute")
    }

    const job: YtJob = {
      id: randomUUID(),
      ownerId: actor.id,
      url,
      title: null,
      format: body.format,
      quality: body.quality,
      status: "processing",
      progress: 0,
      error: null,
      createdAt: new Date().toISOString(),
    }
    addJob(job)
    runYtDlp(job)
    return toDTO(job)
  }

  /** The caller's own conversions, newest first. */
  @Get("yt-convert")
  public async listJobs(@Request() req: ExpressRequest): Promise<{ jobs: YtJobDTO[] }> {
    const actor = actorFrom(req)
    return {
      jobs: allJobs()
        .filter((job) => job.ownerId === actor.id)
        .reverse()
        .map(toDTO),
    }
  }

  /** Low Poly Pets: queue a photo (the raw image is the body) for background removal. */
  @Post("cutouts")
  public async queueCutout(@Request() req: ExpressRequest): Promise<{ id: string }> {
    const actor = actorFrom(req)
    const type = (req.headers["content-type"] ?? "").split(";")[0].trim()
    if (!type.startsWith("image/")) throw new HttpError(415, "Only pictures can be cut out")
    const photo = await readPhoto(req, MAX_PHOTO_BYTES)
    if (photo.length === 0) throw new HttpError(400, "The photo was empty")
    const id = await queueCutout(actor.id, type, photo)
    this.setStatus(201)
    return { id }
  }

  /** Where a queued photo is; a finished cut-out is handed over once, then deleted. */
  @Get("cutouts/{id}")
  public async getCutout(
    @Request() req: ExpressRequest,
    @Path() id: string
  ): Promise<CutoutStatus> {
    const actor = actorFrom(req)
    const status = await cutoutStatus(actor.id, id)
    if (!status) throw new HttpError(404, "No such cut-out")
    return status
  }

  /** Low Poly Pets: queue a pet's photo (the raw image is the body) to find its eyes and nose. */
  @Post("faces")
  public async queueFace(@Request() req: ExpressRequest): Promise<{ id: string }> {
    const actor = actorFrom(req)
    const type = (req.headers["content-type"] ?? "").split(";")[0].trim()
    if (!type.startsWith("image/"))
      throw new HttpError(415, "Only pictures can be checked for a face")
    const photo = await readPhoto(req, MAX_PHOTO_BYTES)
    if (photo.length === 0) throw new HttpError(400, "The photo was empty")
    const id = await queueFace(actor.id, type, photo)
    this.setStatus(201)
    return { id }
  }

  /** Where a face job is; the found points are handed over once, then deleted. */
  @Get("faces/{id}")
  public async getFace(@Request() req: ExpressRequest, @Path() id: string): Promise<FaceStatus> {
    const actor = actorFrom(req)
    const status = await faceStatus(actor.id, id)
    if (!status) throw new HttpError(404, "No such face job")
    return status
  }
}
