/*
 * The cartridges on the Jackbox shelf. `id` is what the launch agent is told to start: it has
 * to match `^[a-z0-9-]{1,32}$` and a row of the game VM's /etc/jbx/packs.tsv (plan 8.1, 8.4).
 * JACKBOX_PACKS (comma-separated ids) says which are installed on the machine; unset, all are.
 */

export type JackboxPack = {
  id: string
  title: string
  /** The big mark on the case's spine. */
  mark: string
  /** Shelf order groups: the numbered party packs, then the rest. */
  kind: "party-pack" | "other"
}

const partyPacks: JackboxPack[] = Array.from({ length: 12 }, (_, i) => ({
  id: `pp${i + 1}`,
  title: `Party Pack ${i + 1}`,
  mark: String(i + 1),
  kind: "party-pack" as const,
}))

export const JACKBOX_PACKS: readonly JackboxPack[] = [
  ...partyPacks,
  { id: "party-starter", title: "Party Starter", mark: "PS", kind: "other" },
  { id: "naughty", title: "Naughty Pack", mark: "NP", kind: "other" },
  { id: "survey-scramble", title: "Survey Scramble", mark: "SS", kind: "other" },
  { id: "quiplash", title: "Quiplash", mark: "Q", kind: "other" },
  { id: "quiplash2", title: "Quiplash 2 InterLASHional", mark: "Q2", kind: "other" },
  { id: "quiplash3", title: "Quiplash 3", mark: "Q3", kind: "other" },
  { id: "drawful2", title: "Drawful 2", mark: "D2", kind: "other" },
]

export const PACK_ID_RE = /^[a-z0-9-]{1,32}$/

export function findPack(id: string | null | undefined): JackboxPack | null {
  if (!id) return null
  return JACKBOX_PACKS.find((p) => p.id === id) ?? null
}

/** The ids of the packs on the machine: JACKBOX_PACKS, or every pack when it is unset. */
export function installedPackIds(
  env: Record<string, string | undefined> = process.env
): Set<string> {
  const raw = (env.JACKBOX_PACKS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  if (raw.length === 0) return new Set(JACKBOX_PACKS.map((p) => p.id))
  return new Set(raw.filter((id) => findPack(id) !== null))
}
