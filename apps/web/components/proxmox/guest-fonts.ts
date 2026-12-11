import localFont from "next/font/local"

/*
 * The typefaces the guests' own interfaces are set in, for the name on each card. One
 * weight each, latin only, never preloaded: a card's name is not worth a blocking fetch.
 * The files are the fontsource builds, kept in the repo because fetching from Google
 * Fonts at build time fails on the box. All four are under the SIL Open Font License.
 */

/** Jellyfin's web client. */
export const notoSans = localFont({
  src: "../../app/fonts/guests/noto-sans-latin-600.woff2",
  weight: "600",
  display: "swap",
  preload: false,
})

/** Pi-hole's admin pages (Source Sans, through AdminLTE). */
export const sourceSans = localFont({
  src: "../../app/fonts/guests/source-sans-3-latin-600.woff2",
  weight: "600",
  display: "swap",
  preload: false,
})

/** Sonarr and Radarr. */
export const roboto = localFont({
  src: "../../app/fonts/guests/roboto-latin-500.woff2",
  weight: "500",
  display: "swap",
  preload: false,
})

/** A dot-matrix face for World Flipper, after the game's pixel art rather than its own type. */
export const dotGothic = localFont({
  src: "../../app/fonts/guests/dotgothic16-latin-400.woff2",
  weight: "400",
  display: "swap",
  preload: false,
})
