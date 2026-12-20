/* Class strings shared by the Delay Lama page's buttons and fields: 8px corners, 150ms snap. */
const base =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-medium outline-none transition-[background-color,border-color,box-shadow] duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)] disabled:cursor-not-allowed disabled:opacity-50"

export const buttonPrimary = `${base} bg-gc-ink text-gc-paper hover:bg-gc-ink-soft`
export const buttonQuiet = `${base} border border-gc-surface-hover text-gc-ink hover:border-gc-ink`
export const buttonQuietOn = `${base} border border-gc-ink bg-gc-surface text-gc-ink`
export const field =
  "h-10 rounded-lg border border-gc-surface-hover bg-gc-paper px-3 text-sm text-gc-ink outline-none transition-[border-color,box-shadow] duration-150 ease-snap focus-visible:border-gc-ink focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]"
