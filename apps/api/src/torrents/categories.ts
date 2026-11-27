/*
 * What a torrent search can be narrowed to. Prowlarr speaks Newznab category numbers, where
 * each thousand is a family (2000 movies, 5000 TV, 6000 adult) and the numbers inside it are
 * its sub-categories.
 */

export const TORRENT_CATEGORIES = [
  "all",
  "movies",
  "tv",
  "music",
  "games",
  "software",
  "books",
  "adult",
] as const

export type TorrentCategory = (typeof TORRENT_CATEGORIES)[number]

const ADULT = 6000

// "all" names every family but the adult one, so adult-only indexers are not even asked.
const NEWZNAB: Record<TorrentCategory, number[]> = {
  all: [1000, 2000, 3000, 4000, 5000, 7000, 8000],
  movies: [2000],
  tv: [5000],
  music: [3000],
  games: [1000, 4050],
  software: [4000],
  books: [7000],
  adult: [ADULT],
}

/** The Newznab numbers Prowlarr is asked for when searching a category. */
export const newznabCategories = (category: TorrentCategory): number[] => NEWZNAB[category]

type Categorised = { categories?: { id?: number }[] }

const isAdult = (release: Categorised): boolean =>
  (release.categories ?? []).some((c) => Math.floor((c.id ?? 0) / 1000) * 1000 === ADULT)

/**
 * Whether a release belongs in a category's results. General indexers file adult releases
 * next to everything else and some answer with them whatever was asked, so adult releases
 * are shown under "adult" and nowhere else.
 */
export const belongsIn = (category: TorrentCategory, release: Categorised): boolean =>
  isAdult(release) === (category === "adult")
