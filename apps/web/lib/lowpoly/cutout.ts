// Turning a dropped photo into a cut-out for Low Poly Pets (by @jeanxcrj). HEIC photos are
// converted to JPEG here in the browser. Anything that isn't already see-through goes to the
// box, where a worker removes the background (IMG.LY's model) and the page collects the result.

import { alphaShare } from "./engine"

type Progress = (message: string) => void

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
/** Longest side sent to the box: plenty for a 560px working image, quick to upload. */
const SEND_SIZE = 2048
const POLL_MS = 1000

type CutoutStatus =
  | { state: "waiting"; ahead: number }
  | { state: "working" }
  | { state: "done"; png: string }
  | { state: "failed"; error: string }

function isHeic(file: File): boolean {
  return /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
}

/** iPhone photos are often HEIC, which Chrome can't decode: convert those to JPEG. */
async function decodable(file: File, progress: Progress): Promise<File> {
  if (!isHeic(file)) {
    try {
      ;(await createImageBitmap(file)).close()
      return file
    } catch {
      // some HEIC files come without the right type or name; try converting
    }
  }
  progress("Converting HEIC photo…")
  const { default: heic2any } = await import("heic2any")
  const out = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.92 })
  return new File([Array.isArray(out) ? out[0] : out], file.name.replace(/\.hei[cf]$/i, ".jpg"), {
    type: "image/jpeg",
  })
}

export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || /\.hei[cf]$/i.test(file.name)
}

/** The photo as a JPEG no bigger than SEND_SIZE on its longest side. */
async function forSending(photo: ImageBitmap): Promise<Blob> {
  const k = Math.min(1, SEND_SIZE / Math.max(photo.width, photo.height))
  const c = document.createElement("canvas")
  c.width = Math.round(photo.width * k)
  c.height = Math.round(photo.height * k)
  const x = c.getContext("2d")
  if (!x) throw new Error("This browser can't draw on a canvas")
  x.drawImage(photo, 0, 0, c.width, c.height)
  return new Promise((resolve, reject) =>
    c.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("The photo could not be read"))),
      "image/jpeg",
      0.92
    )
  )
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { credentials: "include", ...init })
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: res.statusText }))
    throw new Error(body.message || `The server said ${res.status}`)
  }
  return res.json() as Promise<T>
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Send the photo to the box and wait for its cut-out. */
async function removeOnServer(photo: ImageBitmap, progress: Progress): Promise<ImageBitmap> {
  progress("Sending the photo…")
  const body = await forSending(photo)
  const { id } = await api<{ id: string }>("/utilities/cutouts", {
    method: "POST",
    headers: { "Content-Type": "image/jpeg" },
    body,
  })
  for (;;) {
    const s = await api<CutoutStatus>(`/utilities/cutouts/${id}`)
    if (s.state === "done") {
      const bytes = Uint8Array.from(atob(s.png), (ch) => ch.charCodeAt(0))
      return createImageBitmap(new Blob([bytes], { type: "image/png" }))
    }
    if (s.state === "failed") throw new Error(s.error)
    progress(
      s.state === "working"
        ? "Removing background…"
        : s.ahead > 0
          ? `Waiting for the server: ${s.ahead} photo${s.ahead === 1 ? "" : "s"} ahead`
          : "Waiting for the server…"
    )
    await wait(POLL_MS)
  }
}

/** The photo as dropped, and the same photo with its background removed. */
export async function cutOut(
  file: File,
  progress: Progress
): Promise<{ original: ImageBitmap; cutout: ImageBitmap }> {
  const usable = await decodable(file, progress)
  const original = await createImageBitmap(usable)
  // a PNG that is already a cut-out keeps its own transparency
  if (alphaShare(original) > 0.03) return { original, cutout: original }
  return { original, cutout: await removeOnServer(original, progress) }
}
