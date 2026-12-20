import { readFileSync } from "node:fs"
import { inflateSync } from "node:zlib"

/** An 8-bit RGBA, non-interlaced PNG's pixels: enough for the theme's images in tests. */
export function readRgbaPng(path: string): { width: number; height: number; data: Uint8Array } {
  const file = readFileSync(path)
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  let width = 0
  let height = 0
  const idat: Uint8Array[] = []
  for (let o = 8; o < file.length; ) {
    const len = view.getUint32(o)
    const type = file.toString("ascii", o + 4, o + 8)
    const body = file.subarray(o + 8, o + 8 + len)
    if (type === "IHDR") {
      width = view.getUint32(o + 8)
      height = view.getUint32(o + 12)
      if (body[8] !== 8 || body[9] !== 6 || body[12] !== 0) throw new Error("not 8-bit RGBA")
    } else if (type === "IDAT") idat.push(body)
    o += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * 4
  const data = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? data[y * stride + x - 4] : 0
      const b = y > 0 ? data[(y - 1) * stride + x] : 0
      const c = x >= 4 && y > 0 ? data[(y - 1) * stride + x - 4] : 0
      let pred = 0
      if (filter === 1) pred = a
      else if (filter === 2) pred = b
      else if (filter === 3) pred = (a + b) >> 1
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      data[y * stride + x] = (line[x] + pred) & 0xff
    }
  }
  return { width, height, data }
}
