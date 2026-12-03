// Button looks for Low Poly Pets, matching the storage cards' white button. Kept apart from
// the client components so the server page can use them too.

const shape =
  "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm transition-colors duration-150 ease-snap disabled:pointer-events-none disabled:opacity-40"

/** A white button on a grey card. */
export const btn = `${shape} bg-gc-paper text-gc-ink hover:bg-gc-surface-hover`
/** A grey button on the white page. */
export const btnSoft = `${shape} bg-gc-surface text-gc-ink hover:bg-gc-surface-hover`
/** A dark button: the main action, or a tool that is switched on. */
export const btnOn = `${shape} bg-gc-ink text-gc-paper hover:bg-gc-ink/85`
