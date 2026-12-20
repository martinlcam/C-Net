/*
 * Themes follow MonkSynth's layout (README "Themes"): a folder with a theme.json and any of
 * these PNGs, a missing or 1x1 one falling back to the art drawn in code. Folders live in
 * public/delay-lama/themes/<id>/ and are listed in themes/index.json.
 */

export const THEME_ROOT = "/delay-lama/themes"

/** Each image a theme may hold, with the size MonkSynth gives it. */
export const THEME_FILES = {
  background: "background.png", // 360x510
  monkStrip: "monk-strip.png", // 5x6 frames of 314x311
  knobLeft: "knob-left.png", // 50x3000, 60 frames
  knobRight: "knob-right.png", // 50x3000, 60 frames
  faderLarge: "fader-down-large.png",
  faderSmDown: "fader-down-sm.png",
  faderSmRight: "fader-right-sm.png",
  info: "info.png", // 253x275
} as const

export type ThemeImageKey = keyof typeof THEME_FILES

export type ThemeInfo = {
  name: string
  author?: string
  version?: string
  description?: string
  url?: string
}

export type ThemeImage = { src: string; width: number; height: number }

export type Theme = {
  id: string
  info: ThemeInfo
  images: Partial<Record<ThemeImageKey, ThemeImage>>
}

export type ThemeIndex = { themes: { id: string }[] }

/** Parses a theme.json: only `name` is required; the rest are single-line strings. */
export function parseThemeInfo(raw: unknown, fallbackName: string): ThemeInfo {
  const obj = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {}
  const str = (k: string) => (typeof obj[k] === "string" ? (obj[k] as string) : undefined)
  return {
    name: str("name") ?? fallbackName,
    author: str("author"),
    version: str("version"),
    description: str("description"),
    url: str("url"),
  }
}

/** Only http(s) links from a theme's credits are made clickable. */
export function safeUrl(url: string | undefined): string | undefined {
  return url && /^https?:\/\//i.test(url) ? url : undefined
}

function probe(src: string): Promise<ThemeImage | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () =>
      // MonkSynth's placeholders are 1x1: treat them as "no image"
      resolve(
        img.naturalWidth > 1 && img.naturalHeight > 1
          ? { src, width: img.naturalWidth, height: img.naturalHeight }
          : null
      )
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export async function loadTheme(id: string): Promise<Theme> {
  const base = `${THEME_ROOT}/${encodeURIComponent(id)}`
  let info: ThemeInfo = { name: id }
  try {
    const res = await fetch(`${base}/theme.json`)
    if (res.ok) info = parseThemeInfo(await res.json(), id)
  } catch {
    // an unreadable theme.json leaves the plain name
  }
  const keys = Object.keys(THEME_FILES) as ThemeImageKey[]
  const found = await Promise.all(keys.map((k) => probe(`${base}/${THEME_FILES[k]}`)))
  const images: Theme["images"] = {}
  keys.forEach((k, i) => {
    const img = found[i]
    if (img) images[k] = img
  })
  return { id, info, images }
}

/** The theme the page starts on when its folder exists; MonkSynth's plain default otherwise. */
export const PREFERRED_THEME = "classic"
export const FALLBACK_THEME = "default"

async function themeExists(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${THEME_ROOT}/${encodeURIComponent(id)}/theme.json`)
    const type = res.headers.get("content-type") ?? ""
    // a missing folder can come back as the site's HTML 404 page, so look at what arrived
    return res.ok && !type.includes("text/html")
  } catch {
    return false
  }
}

/** The listed themes whose folders exist, with the one to start on. */
export async function loadThemeIndex(): Promise<{ ids: string[]; initial: string }> {
  let listed: string[] = [FALLBACK_THEME, PREFERRED_THEME]
  try {
    const res = await fetch(`${THEME_ROOT}/index.json`)
    if (res.ok) {
      const json = (await res.json()) as ThemeIndex
      if (Array.isArray(json.themes) && json.themes.length > 0)
        listed = json.themes.map((t) => t.id).filter((id) => typeof id === "string")
    }
  } catch {
    // keep the built-in list
  }
  if (!listed.includes(FALLBACK_THEME)) listed.unshift(FALLBACK_THEME)
  const present = await Promise.all(listed.map((id) => themeExists(id)))
  const ids = listed.filter((id, i) => id === FALLBACK_THEME || present[i])
  return { ids, initial: ids.includes(PREFERRED_THEME) ? PREFERRED_THEME : FALLBACK_THEME }
}
