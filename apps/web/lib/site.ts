/*
 * The facts every page's metadata is built from. The site is served from
 * martin.cam; set NEXT_PUBLIC_SITE_URL to override it (a preview, a tunnel).
 */
const CANONICAL_SITE_URL = "https://martin.cam"

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.NODE_ENV === "production" ? CANONICAL_SITE_URL : "http://localhost:3001")

export const SITE_NAME = "Martin Cam"
export const SITE_TITLE = "Martin Cam"
export const SITE_DESCRIPTION =
  "Martin Cam is the VP of Engineering at Futurity in Vancouver, Canada. This is his portfolio: a self-hosted homelab dashboard, a peg-solitaire solver, and a live EEG readout."

export const SOCIAL = {
  github: "https://github.com/martinlcam",
  linkedin: "https://www.linkedin.com/in/martin-xoku",
  instagram: "https://www.instagram.com/_martincam_/",
}

/** Public pages, for the sitemap. Signed-in and sign-in routes are left out. */
export const PUBLIC_ROUTES = [
  { path: "/", changeFrequency: "weekly", priority: 1 },
  { path: "/bfida", changeFrequency: "monthly", priority: 0.8 },
  { path: "/bd", changeFrequency: "monthly", priority: 0.8 },
  { path: "/bd/writeup", changeFrequency: "monthly", priority: 0.7 },
  { path: "/deployment", changeFrequency: "monthly", priority: 0.7 },
  { path: "/doku", changeFrequency: "monthly", priority: 0.7 },
  { path: "/delay-lama", changeFrequency: "monthly", priority: 0.8 },
  { path: "/delay-lama/writeup", changeFrequency: "monthly", priority: 0.7 },
  { path: "/attributions", changeFrequency: "monthly", priority: 0.3 },
] as const
