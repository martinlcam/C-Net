const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"

async function req<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(options.headers as Record<string, string>) },
    ...options,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: res.statusText }))
    throw new Error(body.message || "Request failed")
  }
  return res.json() as Promise<T>
}

export type YtFormat = "mp3" | "mp4"
export type YtQuality = "best" | "720" | "480" | "audio-only"

export type YtConvertRequest = {
  url: string
  format: YtFormat
  quality: YtQuality
}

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
  createdAt: string
}

export const submitYtConvert = (body: YtConvertRequest) =>
  req<YtJob>("/utilities/yt-convert", {
    method: "POST",
    body: JSON.stringify(body),
  })

export const getYtJob = (jobId: string) =>
  req<YtJob>(`/utilities/yt-convert/${encodeURIComponent(jobId)}`)

export const listYtJobs = () => req<{ jobs: YtJob[] }>("/utilities/yt-convert").then((r) => r.jobs)

export function ytDownloadUrl(jobId: string): string {
  return `${API_BASE}/utilities/yt-convert/${encodeURIComponent(jobId)}/download`
}
