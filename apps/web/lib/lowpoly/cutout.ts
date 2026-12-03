// Turning a dropped photo into a cut-out for Low Poly Pets (by @jeanxcrj). HEIC photos are
// converted to JPEG here in the browser. Anything that isn't already see-through goes to the
// box, where a worker removes the background (IMG.LY's model) and the page collects the result.

import { type Progress, sendToBox } from "./box"
import { alphaShare } from "./engine"

/** Longest side sent to the box: plenty for a 560px working image, quick to upload. */
const SEND_SIZE = 2048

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

/** Send the photo to the box and wait for its cut-out. */
async function removeOnServer(photo: ImageBitmap, progress: Progress): Promise<ImageBitmap> {
  progress("Sending the photo…")
  const { png } = await sendToBox<{ png: string }>(
    "/utilities/cutouts",
    await forSending(photo),
    progress,
    "Removing background…"
  )
  const bytes = Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0))
  return createImageBitmap(new Blob([bytes], { type: "image/png" }))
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
