import type { JackboxStatus } from "@/lib/jackbox-api"

/*
 * Who the page names as the host of the game on the stage: whoever started it. The machine's
 * status says so, by display name (never an email; apps/api's jackbox service). In the moment
 * between this page's own pick and the machine's answer the status has no owner yet, and the
 * host is the person looking at the page.
 */

/** A name longer than this is cut, so one line under the stage always holds it. */
export const MAX_HOST_CHARS = 40

function tidy(name: string | null | undefined): string {
  const clean = (name ?? "").replace(/\s+/g, " ").trim()
  const chars = Array.from(clean)
  return chars.length > MAX_HOST_CHARS ? `${chars.slice(0, MAX_HOST_CHARS - 1).join("")}…` : clean
}

/**
 * The host's name, or null when there is no game to host. `status` is the one the stage is
 * drawn for; `picking` says a start from this page is still out; `you` is the display name of
 * whoever is signed in here.
 */
export function hostName(
  status: Pick<JackboxStatus, "state" | "owner" | "youAreOwner"> | null,
  picking: boolean,
  you: string | null | undefined
): string | null {
  if (!status || status.state === "idle" || status.state === "offline") return null
  const owner = tidy(status.owner)
  if (owner) return owner
  // The machine has not named anyone: only this page's own start can be put a name to.
  if (!picking && !status.youAreOwner) return null
  return tidy(you) || "You"
}
