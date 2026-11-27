"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { motion, useReducedMotion } from "framer-motion"
import { AlertCircle, CheckCircle2, CirclePlay, Download, Music, Video } from "lucide-react"
import { useState } from "react"
import { Spinner } from "@/components/Spinner"
import {
  listYtJobs,
  submitYtConvert,
  type YtFormat,
  type YtJob,
  type YtQuality,
  ytDownloadUrl,
} from "@/lib/utilities-api"
import { Button } from "@/stories/button/button"
import { SNAP } from "../_components/dash-page"
import { ColorConverter } from "./_components/color-converter"
import { HashComparator } from "./_components/hash-comparator"
import { ImageCompressor } from "./_components/image-compressor"
import { JwtDecoder } from "./_components/jwt-decoder"
import { PasswordGenerator } from "./_components/password-generator"
import { QrGenerator } from "./_components/qr-generator"

const FORMATS: { id: YtFormat; label: string; icon: typeof Music }[] = [
  { id: "mp3", label: "MP3", icon: Music },
  { id: "mp4", label: "MP4", icon: Video },
]

const QUALITIES: { id: YtQuality; label: string; forFormat: YtFormat[] }[] = [
  { id: "best", label: "Best", forFormat: ["mp3", "mp4"] },
  { id: "720", label: "720p", forFormat: ["mp4"] },
  { id: "480", label: "480p", forFormat: ["mp4"] },
  { id: "audio-only", label: "Audio only", forFormat: ["mp3"] },
]

function YtConverter() {
  const queryClient = useQueryClient()
  const [url, setUrl] = useState("")
  const [format, setFormat] = useState<YtFormat>("mp3")
  const [quality, setQuality] = useState<YtQuality>("best")

  const convert = useMutation({
    mutationFn: submitYtConvert,
    onSuccess: () => {
      setUrl("")
      void queryClient.invalidateQueries({ queryKey: ["yt-jobs"] })
    },
  })

  const jobs = useQuery({
    queryKey: ["yt-jobs"],
    queryFn: listYtJobs,
    refetchInterval: (query) => {
      const data = query.state.data
      if (!data) return false
      return data.some((j) => j.status === "queued" || j.status === "processing") ? 2000 : false
    },
    retry: false,
  })

  const isValidUrl = url.trim().length > 0

  const availableQualities = QUALITIES.filter((q) => q.forFormat.includes(format))
  if (!availableQualities.find((q) => q.id === quality)) {
    if (quality !== "best") setQuality("best")
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg bg-gc-surface p-6">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-500/10">
            <CirclePlay className="h-5 w-5 text-red-500" />
          </div>
          <div>
            <h3 className="font-semibold text-gc-ink">YouTube Converter</h3>
            <p className="text-gc-faint text-sm">Download YouTube videos as MP3 or MP4</p>
          </div>
        </div>

        <div className="space-y-4">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Paste a YouTube URL"
            className="h-11 w-full rounded-lg border border-transparent bg-gc-paper px-4 text-gc-ink text-sm outline-none transition-[border-color,box-shadow] duration-150 ease-snap placeholder:text-gc-faint focus:border-gc-surface-hover focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"
          />

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg bg-gc-paper p-1">
              {FORMATS.map((f) => {
                const active = f.id === format
                const Icon = f.icon
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormat(f.id)}
                    className={`relative flex h-9 items-center gap-1.5 rounded-md px-4 text-sm transition-colors duration-150 ease-snap ${active ? "text-gc-ink" : "text-gc-faint hover:text-gc-ink"}`}
                  >
                    {active ? (
                      <motion.span
                        layoutId="yt-format"
                        className="absolute inset-0 rounded-md bg-gc-surface shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                        transition={{ duration: 0.2, ease: SNAP }}
                      />
                    ) : null}
                    <span className="relative flex items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5" />
                      {f.label}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="inline-flex rounded-lg bg-gc-paper p-1">
              {availableQualities.map((q) => {
                const active = q.id === quality
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setQuality(q.id)}
                    className={`relative h-9 rounded-md px-3 text-sm transition-colors duration-150 ease-snap ${active ? "text-gc-ink" : "text-gc-faint hover:text-gc-ink"}`}
                  >
                    {active ? (
                      <motion.span
                        layoutId="yt-quality"
                        className="absolute inset-0 rounded-md bg-gc-surface shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                        transition={{ duration: 0.2, ease: SNAP }}
                      />
                    ) : null}
                    <span className="relative">{q.label}</span>
                  </button>
                )
              })}
            </div>

            <Button
              onClick={() => convert.mutate({ url: url.trim(), format, quality })}
              disabled={!isValidUrl || convert.isPending}
              className="ml-auto"
            >
              {convert.isPending ? <Spinner size={16} /> : "Convert"}
            </Button>
          </div>

          {convert.isError ? (
            <p className="text-accent-red-80 text-sm">{convert.error.message}</p>
          ) : null}
        </div>
      </div>

      {jobs.data && jobs.data.length > 0 ? (
        <div className="space-y-2">
          <h3 className="px-1 font-semibold text-gc-ink-soft text-xs uppercase tracking-wider">
            Recent
          </h3>
          <div className="divide-y divide-gc-surface-hover rounded-lg bg-gc-surface">
            {jobs.data.map((job) => (
              <JobRow key={job.id} job={job} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function JobRow({ job }: { job: YtJob }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <StatusIcon status={job.status} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-gc-ink text-sm">{job.title ?? job.url}</p>
        <p className="text-gc-faint text-xs">
          {job.format.toUpperCase()}
          {job.status === "processing" ? ` · ${job.progress}%` : null}
          {job.status === "failed" && job.error ? ` · ${job.error}` : null}
        </p>
      </div>
      {job.status === "processing" ? (
        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-gc-paper">
          <motion.div
            className="h-full rounded-full bg-gc-blue"
            initial={{ width: 0 }}
            animate={{ width: `${job.progress}%` }}
            transition={{ duration: 0.3, ease: SNAP }}
          />
        </div>
      ) : null}
      {job.status === "completed" && job.downloadUrl ? (
        <a
          href={ytDownloadUrl(job.id)}
          download
          className="rounded-lg p-2 text-gc-faint transition-colors duration-150 ease-snap hover:bg-gc-paper hover:text-gc-ink"
        >
          <Download className="h-4 w-4" />
        </a>
      ) : null}
    </div>
  )
}

function StatusIcon({ status }: { status: YtJob["status"] }) {
  switch (status) {
    case "queued":
      return <Spinner size={16} className="text-gc-faint" />
    case "processing":
      return <Spinner size={16} className="text-gc-blue" />
    case "completed":
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-gc-green" />
    case "failed":
      return <AlertCircle className="h-4 w-4 shrink-0 text-accent-red-80" />
  }
}

export default function UtilitiesPage() {
  const reduce = useReducedMotion()
  return (
    <div className="flex flex-col">
      <header className="pb-6">
        <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.08em] text-gc-faint">
          Tools
        </p>
        <h1 className="font-semibold text-3xl leading-none tracking-tight">Utilities</h1>
      </header>
      <motion.div
        className="flex-1 space-y-6"
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: SNAP }}
      >
        <YtConverter />
        <div className="grid gap-6 lg:grid-cols-2">
          <QrGenerator />
          <PasswordGenerator />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <HashComparator />
          <ImageCompressor />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <JwtDecoder />
          <ColorConverter />
        </div>
      </motion.div>
    </div>
  )
}
