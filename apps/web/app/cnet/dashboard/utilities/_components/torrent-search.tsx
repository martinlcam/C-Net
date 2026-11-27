"use client"

import { useMutation } from "@tanstack/react-query"
import { Check, ChevronDown, ExternalLink, Link2, Magnet } from "lucide-react"
import { useMemo, useState } from "react"
import { Spinner } from "@/components/Spinner"
import {
  searchTorrents,
  type TorrentCategory,
  type TorrentResult,
  torrentMagnet,
} from "@/lib/utilities-api"
import { Button } from "@/stories/button/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/stories/dropdown-menu/dropdown-menu"
import { caption } from "../../_components/dash-page"
import { formatBytes } from "../../_components/format"
import { CopyChip, field, Segmented, ToolCard } from "./tool-card"

type Sort = "seeders" | "size" | "newest"

const SORTS: { id: Sort; label: string }[] = [
  { id: "seeders", label: "Seeders" },
  { id: "size", label: "Size" },
  { id: "newest", label: "Newest" },
]

// "Everything" leaves adult releases out; they only come back when asked for by name.
const CATEGORIES: { id: TorrentCategory; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "movies", label: "Movies" },
  { id: "tv", label: "TV" },
  { id: "music", label: "Music" },
  { id: "games", label: "Games" },
  { id: "software", label: "Software" },
  { id: "books", label: "Books" },
  { id: "adult", label: "Adult" },
]

const BY: Record<Sort, (a: TorrentResult, b: TorrentResult) => number> = {
  seeders: (a, b) => b.seeders - a.seeders,
  size: (a, b) => b.sizeBytes - a.sizeBytes,
  newest: (a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""),
}

/** "3 days ago", from an ISO date. */
function age(iso: string | null): string | null {
  if (!iso) return null
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (Number.isNaN(days)) return null
  if (days < 1) return "today"
  if (days < 60) return `${days}d ago`
  if (days < 730) return `${Math.floor(days / 30)}mo ago`
  return `${Math.floor(days / 365)}y ago`
}

/** Search every indexer at once and copy a magnet link to paste into a download client. */
export function TorrentSearch() {
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<TorrentCategory>("all")
  const [sort, setSort] = useState<Sort>("seeders")
  const search = useMutation({ mutationFn: searchTorrents })

  const results = useMemo(() => [...(search.data ?? [])].sort(BY[sort]), [search.data, sort])

  return (
    <ToolCard
      icon={Magnet}
      tint="bg-gc-violet/25 text-gc-violet"
      title="Torrent search"
      blurb="Search every indexer at once, then copy the magnet link into your own client."
    >
      <form
        className="flex flex-wrap items-center gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (query.trim().length >= 2) search.mutate({ query: query.trim(), category })
        }}
      >
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search for a title"
          aria-label="Search for a title"
          minLength={2}
          maxLength={200}
          required
          className={`${field} min-w-0 flex-1 basis-full sm:basis-0`}
        />
        <CategoryPicker
          value={category}
          onChange={(next) => {
            setCategory(next)
            // Narrowing a search already on screen should not need a second press of Search.
            if (search.variables) search.mutate({ query: search.variables.query, category: next })
          }}
        />
        <Button type="submit" disabled={search.isPending}>
          {search.isPending ? <Spinner size={16} label="Searching" /> : "Search"}
        </Button>
      </form>

      {search.isPending ? (
        <p className="flex items-center gap-3 py-6 text-gc-faint text-sm">
          <Spinner name="scanning" size={20} className="text-gc-ink" />
          Asking every indexer. The slowest one sets the pace.
        </p>
      ) : null}

      {search.isError ? (
        <p role="alert" className="text-accent-red-80 text-sm">
          {search.error.message}
        </p>
      ) : null}

      {search.isSuccess && results.length === 0 ? (
        <p className="py-6 text-gc-faint text-sm">Nothing found on any indexer.</p>
      ) : null}

      {search.isSuccess && results.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={caption}>{results.length} results</p>
            <Segmented label="Sort by" options={SORTS} value={sort} onChange={setSort} />
          </div>
          <ul className="max-h-[32rem] divide-y divide-gc-surface overflow-y-auto rounded-lg bg-gc-paper">
            {results.map((result) => (
              <Row key={result.id} result={result} />
            ))}
          </ul>
        </>
      ) : null}
    </ToolCard>
  )
}

type CategoryPickerProps = {
  value: TorrentCategory
  onChange: (category: TorrentCategory) => void
}

/** Which kind of release to search for, on the dashboard's own dropdown. */
function CategoryPicker({ value, onChange }: Readonly<CategoryPickerProps>) {
  const [open, setOpen] = useState(false)
  const current = CATEGORIES.find((c) => c.id === value)
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Category: ${current?.label}`}
          className="flex h-11 w-40 flex-none items-center justify-between gap-2 rounded-lg bg-gc-paper px-4 text-gc-ink text-sm outline-none transition-shadow duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"
        >
          {current?.label}
          <ChevronDown
            className={`size-4 flex-none text-gc-faint transition-transform duration-150 ease-snap ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => onChange(next as TorrentCategory)}
        >
          {CATEGORIES.map(({ id, label }) => (
            <DropdownMenuRadioItem key={id} value={id}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Row({ result }: Readonly<{ result: TorrentResult }>) {
  const [copied, setCopied] = useState(false)
  // Set when the browser would not take the link, so it can be copied by hand instead.
  const [shown, setShown] = useState<string | null>(null)
  const link = useMutation({
    mutationFn: () => torrentMagnet(result.id),
    onSuccess: async (magnet) => {
      try {
        await navigator.clipboard.writeText(magnet)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      } catch {
        setShown(magnet)
      }
    },
  })
  const meta = [result.indexer, formatBytes(result.sizeBytes), age(result.publishedAt)]
  if (result.category) meta.push(result.category)

  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="break-words text-gc-ink text-sm">{result.title}</p>
          <p className="mt-1 text-gc-faint text-xs">{meta.filter(Boolean).join(" · ")}</p>
        </div>
        <p className="flex-none text-right font-mono text-xs" title="Seeders / leechers">
          <span className="text-accent-green-80">{result.seeders}</span>
          <span className="text-gc-faint"> / {result.leechers}</span>
        </p>
        {result.infoUrl ? (
          <a
            href={result.infoUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${result.title} on ${result.indexer}`}
            title={`Open on ${result.indexer}`}
            className="flex-none rounded-lg p-2 text-gc-faint transition-colors duration-150 ease-snap hover:bg-gc-surface hover:text-gc-ink"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
          </a>
        ) : null}
        <button
          type="button"
          disabled={link.isPending}
          onClick={() => link.mutate()}
          aria-label={`Copy the magnet link for ${result.title}`}
          className="inline-flex h-9 flex-none items-center gap-2 rounded-lg bg-gc-surface px-3 text-gc-ink text-sm transition-colors duration-150 ease-snap hover:bg-gc-surface-hover disabled:opacity-60"
        >
          {link.isPending ? <Spinner size={14} label="Getting the link" /> : null}
          {!link.isPending && copied ? (
            <Check className="size-4 text-accent-green-70" aria-hidden="true" />
          ) : null}
          {!link.isPending && !copied ? (
            <Link2 className="size-4 text-gc-faint" aria-hidden="true" />
          ) : null}
          <span className="hidden sm:inline">{copied ? "Copied" : "Copy magnet"}</span>
        </button>
      </div>
      {link.isError ? (
        <p role="alert" className="mt-2 text-accent-red-80 text-xs">
          {link.error.message}
        </p>
      ) : null}
      {shown ? (
        <div className="mt-2">
          <CopyChip value={shown} />
        </div>
      ) : null}
    </li>
  )
}
