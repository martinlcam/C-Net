"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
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
import { caption, card } from "../../_components/dash-page"
import { field, Segmented, ToolCard } from "./tool-card"

const FORMATS: { id: YtFormat; label: string; icon: typeof Music }[] = [
  { id: "mp3", label: "MP3", icon: Music },
  { id: "mp4", label: "MP4", icon: Video },
]

const QUALITIES: { id: YtQuality; label: string }[] = [
  { id: "best", label: "Best" },
  { id: "720", label: "720p" },
  { id: "480", label: "480p" },
]

export function YtConverter() {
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
    // only worth asking again while something is still converting
    refetchInterval: ({ state }) =>
      state.data?.some((job) => job.status === "processing") ? 2000 : false,
    retry: false,
  })

  return (
    <div className="space-y-3">
      <ToolCard
        icon={CirclePlay}
        tint="bg-accent-red-60/25 text-accent-red-60"
        title="YouTube Converter"
        blurb="Save a YouTube video as MP3 or MP4"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            convert.mutate({ url: url.trim(), format, quality })
          }}
        >
          <input
            type="url"
            required
            aria-label="YouTube link"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Paste a YouTube link"
            className={field}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Segmented label="Format" options={FORMATS} value={format} onChange={setFormat} />
            {format === "mp4" && (
              <Segmented
                label="Quality"
                options={QUALITIES}
                value={quality}
                onChange={setQuality}
              />
            )}
            <Button type="submit" disabled={convert.isPending} className="ml-auto">
              {convert.isPending ? <Spinner size={16} label="Starting" /> : "Convert"}
            </Button>
          </div>
          {convert.isError && (
            <p role="alert" className="text-accent-red-80 text-sm">
              {convert.error.message}
            </p>
          )}
        </form>
      </ToolCard>

      {jobs.data && jobs.data.length > 0 && (
        <div className={`${card} divide-y divide-gc-surface-hover`}>
          <p className={`${caption} px-4 py-3`}>Recent</p>
          {jobs.data.map((job) => (
            <JobRow key={job.id} job={job} />
          ))}
        </div>
      )}
    </div>
  )
}

function JobRow({ job }: Readonly<{ job: YtJob }>) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      {job.status === "processing" && (
        <Spinner name="downloading" size={20} className="text-gc-blue" />
      )}
      {job.status === "completed" && (
        <CheckCircle2 className="size-5 flex-none text-gc-green" aria-hidden="true" />
      )}
      {job.status === "failed" && (
        <AlertCircle className="size-5 flex-none text-accent-red-80" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-gc-ink text-sm">{job.title ?? job.url}</p>
        <p className="truncate text-gc-faint text-xs">
          {job.format.toUpperCase()}
          {job.status === "processing" && ` · ${job.progress}%`}
          {job.status === "failed" && ` · ${job.error}`}
        </p>
      </div>
      {job.status === "completed" && (
        <a
          href={ytDownloadUrl(job.id)}
          download
          aria-label={`Download ${job.title ?? "file"}`}
          className="rounded-lg p-2 text-gc-faint transition-colors duration-150 ease-snap hover:bg-gc-paper hover:text-gc-ink"
        >
          <Download className="size-4" aria-hidden="true" />
        </a>
      )}
    </div>
  )
}
