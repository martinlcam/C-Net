"use client"

import { useQuery } from "@tanstack/react-query"
import { Plus } from "lucide-react"
import { useEffect, useId, useState } from "react"
import {
  type Episode,
  getContinue,
  getGenres,
  getLatest,
  getLibrary,
  getSeries,
  getTvContinue,
  getTvGenres,
  getTvLatest,
  type Movie,
  type Playable,
  type Series,
} from "@/lib/media-api"
import { useMediaViewStore } from "@/lib/stores/media-view"
import { Button } from "@/stories/button/button"
import { DashPage, SearchStrip, Tabs } from "../_components/dash-page"
import { EpisodeCard } from "./_components/episode-card"
import { MovieCard } from "./_components/movie-card"
import { MovieRow } from "./_components/movie-row"
import { PlayerModal } from "./_components/player-modal"
import { RequestDialog } from "./_components/request-dialog"
import { SeriesCard } from "./_components/series-card"
import { SeriesModal } from "./_components/series-modal"
import { SeriesRow } from "./_components/series-row"

type Tab = "movies" | "tv"

const TABS: { id: Tab; label: string }[] = [
  { id: "movies", label: "Movies" },
  { id: "tv", label: "TV" },
]

function MovieGenreRow({ genre, onPlay }: { genre: string; onPlay: (m: Movie) => void }) {
  const q = useQuery({ queryKey: ["media", "genre", genre], queryFn: () => getLibrary({ genre }) })
  return <MovieRow title={genre} movies={q.data ?? []} onPlay={onPlay} />
}

function SeriesGenreRow({ genre, onOpen }: { genre: string; onOpen: (s: Series) => void }) {
  const q = useQuery({
    queryKey: ["media", "tv-genre", genre],
    queryFn: () => getSeries({ genre }),
  })
  return <SeriesRow title={genre} series={q.data ?? []} onOpen={onOpen} />
}

function MoviesView({ onPlay, search }: { onPlay: (m: Movie) => void; search: string }) {
  const searching = search.trim().length > 0
  const cont = useQuery({ queryKey: ["media", "continue"], queryFn: getContinue })
  const latest = useQuery({ queryKey: ["media", "latest"], queryFn: getLatest })
  const genres = useQuery({ queryKey: ["media", "genres"], queryFn: getGenres })
  const results = useQuery({
    queryKey: ["media", "search", search],
    queryFn: () => getLibrary({ search }),
    enabled: searching,
  })

  if (searching) {
    return (
      <div className="flex flex-wrap gap-3">
        {(results.data ?? []).map((m) => (
          <MovieCard key={m.id} movie={m} onPlay={onPlay} />
        ))}
        {results.isFetched && (results.data ?? []).length === 0 ? (
          <p className="text-gc-faint text-sm">
            Nothing in the library matches “{search}”. Use the Add button to add it.
          </p>
        ) : null}
      </div>
    )
  }
  return (
    <>
      <MovieRow title="Continue Watching" movies={cont.data ?? []} onPlay={onPlay} />
      <MovieRow title="Recently Added" movies={latest.data ?? []} onPlay={onPlay} />
      {(genres.data ?? []).slice(0, 6).map((g) => (
        <MovieGenreRow key={g} genre={g} onPlay={onPlay} />
      ))}
      {!cont.isLoading && !latest.isLoading && (latest.data ?? []).length === 0 ? (
        <p className="text-gc-faint text-sm">
          No movies yet. Use the Add button to add your first one.
        </p>
      ) : null}
    </>
  )
}

function TvView({
  onPlayEpisode,
  onOpenSeries,
  search,
}: {
  onPlayEpisode: (e: Episode) => void
  onOpenSeries: (s: Series) => void
  search: string
}) {
  const searching = search.trim().length > 0
  const cont = useQuery({ queryKey: ["media", "tv-continue"], queryFn: getTvContinue })
  const latest = useQuery({ queryKey: ["media", "tv-latest"], queryFn: getTvLatest })
  const genres = useQuery({ queryKey: ["media", "tv-genres"], queryFn: getTvGenres })
  const results = useQuery({
    queryKey: ["media", "tv-search", search],
    queryFn: () => getSeries({ search }),
    enabled: searching,
  })

  if (searching) {
    return (
      <div className="flex flex-wrap gap-3">
        {(results.data ?? []).map((s) => (
          <SeriesCard key={s.id} series={s} onOpen={onOpenSeries} />
        ))}
        {results.isFetched && (results.data ?? []).length === 0 ? (
          <p className="text-gc-faint text-sm">
            Nothing matches “{search}”. Use the Add button to add it.
          </p>
        ) : null}
      </div>
    )
  }
  return (
    <>
      {(cont.data ?? []).length > 0 ? (
        <section className="space-y-2">
          <h2 className="font-semibold text-lg text-gc-ink">Continue Watching</h2>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {(cont.data ?? []).map((ep) => (
              <EpisodeCard key={ep.id} episode={ep} onPlay={onPlayEpisode} />
            ))}
          </div>
        </section>
      ) : null}
      <SeriesRow title="Recently Added" series={latest.data ?? []} onOpen={onOpenSeries} />
      {(genres.data ?? []).slice(0, 6).map((g) => (
        <SeriesGenreRow key={g} genre={g} onOpen={onOpenSeries} />
      ))}
      {!latest.isLoading && (latest.data ?? []).length === 0 ? (
        <p className="text-gc-faint text-sm">
          No shows yet. Use the Add button to add your first one.
        </p>
      ) : null}
    </>
  )
}

export default function MediaPage() {
  const [tab, setTab] = useState<Tab>("movies")
  // The player plays a queue so it can auto-advance to the next episode.
  const [queue, setQueue] = useState<Playable[] | null>(null)
  const [startIndex, setStartIndex] = useState(0)
  const [openSeries, setOpenSeries] = useState<Series | null>(null)
  const [requesting, setRequesting] = useState(false)
  const [query, setQuery] = useState("")
  const searchId = useId()

  // Hide the bottom-right transfers widget while a title is open for viewing
  // (player or series detail modal). Transfers keep running in the background.
  const setViewing = useMediaViewStore((s) => s.setViewing)
  const viewing = Boolean(queue || openSeries)
  useEffect(() => {
    setViewing(viewing)
    return () => setViewing(false)
  }, [viewing, setViewing])

  const playSingle = (p: Playable) => {
    setStartIndex(0)
    setQueue([p])
  }
  const playEpisode = (ep: Episode, episodes: Episode[]) => {
    const i = Math.max(
      0,
      episodes.findIndex((e) => e.id === ep.id)
    )
    setStartIndex(i)
    setQueue(episodes)
  }

  return (
    <DashPage
      title="Media"
      note="Library"
      flush
      actions={
        <Button onClick={() => setRequesting(true)}>
          <Plus className="size-4" /> Add
        </Button>
      }
    >
      <Tabs
        tabs={TABS}
        value={tab}
        onChange={setTab}
        trailing={
          <SearchStrip
            id={searchId}
            value={query}
            onChange={setQuery}
            placeholder={`Search ${tab === "movies" ? "movies" : "shows"}`}
            ruled={false}
          />
        }
      />

      <div className="space-y-8 px-8 pb-8">
        {tab === "movies" ? (
          <MoviesView onPlay={playSingle} search={query} />
        ) : (
          <TvView onPlayEpisode={playSingle} onOpenSeries={setOpenSeries} search={query} />
        )}
      </div>

      {openSeries ? (
        <SeriesModal series={openSeries} onClose={() => setOpenSeries(null)} onPlay={playEpisode} />
      ) : null}
      {queue ? (
        <PlayerModal queue={queue} startIndex={startIndex} onClose={() => setQueue(null)} />
      ) : null}
      {requesting ? <RequestDialog initialMode={tab} onClose={() => setRequesting(false)} /> : null}
    </DashPage>
  )
}
