/*
 * Plain values shared by the sheet's pieces. They live outside Sheet.tsx so a
 * server component can import them: a "use client" file hands server code
 * references, not the strings themselves.
 */

/* a caption set in the sheet's small spaced mono, as in the hero */
export const caption = "font-mono text-[10px] uppercase tracking-[0.18em] text-gc-muted"
/* one white box of the sheet */
export const cell = "relative bg-gc-page"
/* the site's motion curve, for framer-motion (see --ease-snap) */
export const SNAP = [0.22, 1, 0.36, 1] as const
