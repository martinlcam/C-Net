import { randomUUID } from "node:crypto"
import { magnetFromHash, magnetFromTorrent } from "@cnet/engine"
import { Controller, Get, Path, Query, Route, Security } from "tsoa"
import { HttpError } from "../middleware/error.middleware"
import { belongsIn, newznabCategories, type TorrentCategory } from "../torrents/categories"

/*
 * Torrent search: one query across every indexer Prowlarr has, and a magnet link for
 * whichever result is picked. Nothing is downloaded here; the link is for pasting into a
 * client on the caller's own machine.
 */

const SEARCH_TIMEOUT_MS = 45_000
const LINK_TIMEOUT_MS = 20_000
const MAX_RESULTS = 200
const MAX_TORRENT_BYTES = 5 * 1024 * 1024
const MAX_REDIRECTS = 5
const REMEMBER_MS = 60 * 60 * 1000
const MAX_REMEMBERED = 5000

type ProwlarrRelease = {
  title?: string
  size?: number
  seeders?: number
  leechers?: number
  indexer?: string
  publishDate?: string
  protocol?: string
  categories?: { id?: number; name?: string }[]
  infoUrl?: string
  magnetUrl?: string
  downloadUrl?: string
  infoHash?: string
}

export type TorrentResultDTO = {
  id: string
  title: string
  sizeBytes: number
  seeders: number
  leechers: number
  indexer: string
  publishedAt: string | null
  category: string | null
  /** The release's page on its indexer, when the indexer gives one. */
  infoUrl: string | null
}

type Remembered = { title: string; release: ProwlarrRelease; at: number }

/*
 * Prowlarr's download links carry its API key and its LAN address, so they never leave the
 * server. A search remembers each release under a random id and the browser asks for the
 * magnet by that id.
 */
const remembered = new Map<string, Remembered>()

function remember(release: ProwlarrRelease, title: string): string {
  const now = Date.now()
  for (const [id, entry] of remembered) {
    if (now - entry.at < REMEMBER_MS && remembered.size < MAX_REMEMBERED) break
    remembered.delete(id)
  }
  const id = randomUUID()
  remembered.set(id, { title, release, at: now })
  return id
}

function prowlarr(): { host: string; apiKey: string } {
  const host = process.env.PROWLARR_HOST?.replace(/\/$/, "")
  const apiKey = process.env.PROWLARR_API_KEY
  if (!host || !apiKey) throw new HttpError(503, "Prowlarr is not configured on the server")
  return { host, apiKey }
}

const isWebUrl = (value: string | undefined): value is string => /^https?:\/\//i.test(value ?? "")

/**
 * Follow a Prowlarr download link to what it stands for: either it redirects to a magnet,
 * or it serves a .torrent file, which is turned into one.
 */
async function magnetBehind(downloadUrl: string, title: string): Promise<string> {
  let url = downloadUrl
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(LINK_TIMEOUT_MS),
    })
    const next = res.headers.get("location")
    if (res.status >= 300 && res.status < 400 && next) {
      if (next.startsWith("magnet:")) return next
      url = new URL(next, url).toString()
      if (!isWebUrl(url)) break
      continue
    }
    if (!res.ok) throw new HttpError(502, `The indexer answered ${res.status} for that release`)
    const file = new Uint8Array(await res.arrayBuffer())
    if (file.length > MAX_TORRENT_BYTES) throw new HttpError(502, "That torrent file is too large")
    try {
      return magnetFromTorrent(file, title)
    } catch {
      throw new HttpError(502, "The indexer did not return a torrent for that release")
    }
  }
  throw new HttpError(502, "The indexer's link did not lead to a torrent")
}

@Route("utilities/torrents")
@Security("jwt", ["superuser"])
export class TorrentsController extends Controller {
  /**
   * GET /utilities/torrents/search?q=&category= — every indexer's matches, best seeded
   * first. Without a category it searches everything except adult releases.
   */
  @Get("search")
  public async searchTorrents(
    @Query() q: string,
    @Query() category: TorrentCategory = "all"
  ): Promise<{ results: TorrentResultDTO[] }> {
    const query = q.trim()
    if (query.length < 2 || query.length > 200) {
      throw new HttpError(400, "Search for between 2 and 200 characters")
    }
    const { host, apiKey } = prowlarr()
    const params = new URLSearchParams({ type: "search", query })
    for (const id of newznabCategories(category)) params.append("categories", String(id))
    const url = `${host}/api/v1/search?${params}`

    let releases: ProwlarrRelease[]
    try {
      const res = await fetch(url, {
        headers: { "X-Api-Key": apiKey },
        signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
      })
      if (!res.ok) throw new Error(`Prowlarr answered ${res.status}`)
      releases = (await res.json()) as ProwlarrRelease[]
    } catch (error) {
      const reason = error instanceof Error ? error.message : "unknown error"
      throw new HttpError(502, `Could not search Prowlarr: ${reason}`)
    }

    const results = releases
      .filter((r) => r.protocol === "torrent" && (r.magnetUrl || r.downloadUrl || r.infoHash))
      .filter((r) => belongsIn(category, r))
      .sort((a, b) => (b.seeders ?? 0) - (a.seeders ?? 0))
      .slice(0, MAX_RESULTS)
      .map((r): TorrentResultDTO => {
        const title = r.title ?? "Untitled"
        return {
          id: remember(r, title),
          title,
          sizeBytes: r.size ?? 0,
          seeders: r.seeders ?? 0,
          leechers: r.leechers ?? 0,
          indexer: r.indexer ?? "Unknown",
          publishedAt: r.publishDate ?? null,
          category: r.categories?.[0]?.name ?? null,
          infoUrl: isWebUrl(r.infoUrl) ? r.infoUrl : null,
        }
      })
    return { results }
  }

  /** GET /utilities/torrents/{id}/magnet — the magnet link for one search result. */
  @Get("{id}/magnet")
  public async torrentMagnet(@Path() id: string): Promise<{ magnet: string }> {
    const entry = remembered.get(id)
    if (!entry) throw new HttpError(404, "That result has expired; search again")
    const { release, title } = entry

    if (release.magnetUrl?.startsWith("magnet:")) return { magnet: release.magnetUrl }
    // The file names its trackers, which a bare hash does not, so prefer it when there is one.
    const link = [release.downloadUrl, release.magnetUrl].find(isWebUrl)
    if (link) {
      try {
        return { magnet: await magnetBehind(link, title) }
      } catch (error) {
        if (!release.infoHash) {
          if (error instanceof HttpError) throw error
          throw new HttpError(502, "Could not reach the indexer for that release")
        }
      }
    }
    if (release.infoHash) return { magnet: magnetFromHash(release.infoHash, title) }
    throw new HttpError(502, "That release has no link")
  }
}
