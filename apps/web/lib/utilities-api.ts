const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"

async function req<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: res.statusText }))
    throw new Error(body.message || "Request failed")
  }
  return res.json() as Promise<T>
}

export type YtFormat = "mp3" | "mp4"
export type YtQuality = "best" | "720" | "480"

export type YtJob = {
  id: string
  url: string
  title: string | null
  format: YtFormat
  quality: YtQuality
  status: "processing" | "completed" | "failed"
  progress: number
  error: string | null
  createdAt: string
}

export const submitYtConvert = (body: { url: string; format: YtFormat; quality: YtQuality }) =>
  req<YtJob>("/utilities/yt-convert", { method: "POST", body: JSON.stringify(body) })

export const listYtJobs = () => req<{ jobs: YtJob[] }>("/utilities/yt-convert").then((r) => r.jobs)

export const ytDownloadUrl = (jobId: string) => `${API_BASE}/utilities/yt-convert/${jobId}/download`

export type TorrentResult = {
  id: string
  title: string
  sizeBytes: number
  seeders: number
  leechers: number
  indexer: string
  publishedAt: string | null
  category: string | null
  infoUrl: string | null
}

export type TorrentCategory =
  | "all"
  | "movies"
  | "tv"
  | "music"
  | "games"
  | "software"
  | "books"
  | "adult"

export type TorrentSearch = { query: string; category: TorrentCategory }

export const searchTorrents = ({ query, category }: TorrentSearch) =>
  req<{ results: TorrentResult[] }>(
    `/utilities/torrents/search?q=${encodeURIComponent(query)}&category=${category}`
  ).then((r) => r.results)

export const torrentMagnet = (id: string) =>
  req<{ magnet: string }>(`/utilities/torrents/${id}/magnet`).then((r) => r.magnet)
