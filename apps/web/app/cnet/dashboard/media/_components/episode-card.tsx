"use client"

import { motion } from "framer-motion"
import { type Episode, TICKS_PER_SECOND } from "@/lib/media-api"
import { cardVariants } from "./motion"
import { PosterImage } from "./poster-image"

function progressPercent(ep: Episode): number {
  if (ep.playedPercentage && ep.playedPercentage > 0) return Math.min(100, ep.playedPercentage)
  if (ep.resumePositionTicks > 0 && ep.runtimeMinutes) {
    const watchedMin = ep.resumePositionTicks / TICKS_PER_SECOND / 60
    return Math.min(100, (watchedMin / ep.runtimeMinutes) * 100)
  }
  return 0
}

export function EpisodeCard({
  episode,
  index = 0,
  onPlay,
}: Readonly<{
  episode: Episode
  index?: number
  onPlay: (e: Episode) => void
}>) {
  const pct = progressPercent(episode)
  const tag =
    episode.seasonNumber != null && episode.episodeNumber != null
      ? `S${episode.seasonNumber}E${episode.episodeNumber} · ${episode.title}`
      : episode.title
  return (
    <motion.button
      type="button"
      variants={cardVariants}
      custom={index}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.97 }}
      onClick={() => onPlay(episode)}
      className="group w-48 shrink-0 text-left focus:outline-none"
      title={`${episode.seriesName ?? ""} ${tag}`}
    >
      <div className="relative aspect-video overflow-hidden rounded-lg bg-gc-surface ring-1 ring-gc-surface-hover transition duration-150 ease-snap group-hover:ring-2 group-hover:ring-gc-faint">
        {episode.posterUrl ? <PosterImage src={episode.posterUrl} alt={episode.title} /> : null}
        {pct > 0 && pct < 100 ? (
          <div className="absolute right-0 bottom-0 left-0 h-1 bg-gc-ink/50">
            <div className="h-full bg-red-600" style={{ width: `${pct}%` }} />
          </div>
        ) : null}
      </div>
      <p className="mt-1 truncate font-medium text-gc-ink text-sm">
        {episode.seriesName ?? episode.title}
      </p>
      <p className="truncate text-gc-faint text-xs">{tag}</p>
    </motion.button>
  )
}
