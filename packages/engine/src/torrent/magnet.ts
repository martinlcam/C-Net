import { createHash } from "node:crypto"

/*
 * Turn a .torrent file into a magnet link.
 *
 * A torrent's identity is the SHA-1 of its `info` dictionary exactly as it is written in
 * the file, so the decoder below keeps track of where each value starts and ends instead
 * of re-encoding anything.
 */

type Bencoded = number | Uint8Array | Bencoded[] | { [key: string]: Bencoded }

const MAX_DEPTH = 64
const MAX_TRACKERS = 20
const text = new TextDecoder()

const isDigit = (byte: number | undefined) => byte !== undefined && byte >= 0x30 && byte <= 0x39

/** Decode the value that starts at `at`; `end` is the index just past it. */
function decode(buf: Uint8Array, at: number, depth = 0): { value: Bencoded; end: number } {
  if (depth > MAX_DEPTH) throw new Error("Torrent is nested too deeply")
  const lead = buf[at]

  if (lead === 0x69) {
    // i<number>e
    const close = buf.indexOf(0x65, at)
    if (close < 0) throw new Error("Unterminated integer")
    return { value: Number(text.decode(buf.subarray(at + 1, close))), end: close + 1 }
  }

  if (lead === 0x6c) {
    // l<values>e
    const list: Bencoded[] = []
    let i = at + 1
    while (buf[i] !== 0x65) {
      const item = decode(buf, i, depth + 1)
      list.push(item.value)
      i = item.end
    }
    return { value: list, end: i + 1 }
  }

  if (lead === 0x64) {
    // d<key><value>...e
    const dict: { [key: string]: Bencoded } = {}
    let i = at + 1
    while (buf[i] !== 0x65) {
      const key = decode(buf, i, depth + 1)
      if (!(key.value instanceof Uint8Array)) throw new Error("Dictionary key is not a string")
      const item = decode(buf, key.end, depth + 1)
      dict[text.decode(key.value)] = item.value
      i = item.end
    }
    return { value: dict, end: i + 1 }
  }

  if (isDigit(lead)) {
    // <length>:<bytes>
    const colon = buf.indexOf(0x3a, at)
    if (colon < 0) throw new Error("Unterminated string length")
    const start = colon + 1
    const end = start + Number(text.decode(buf.subarray(at, colon)))
    if (!Number.isSafeInteger(end) || end > buf.length) throw new Error("String runs past the end")
    return { value: buf.subarray(start, end), end }
  }

  throw new Error("Not a torrent file")
}

const asText = (value: Bencoded | undefined) =>
  value instanceof Uint8Array ? text.decode(value) : undefined

/** Every tracker the file names: `announce`, then each tier of `announce-list`. */
function trackers(root: { [key: string]: Bencoded }): string[] {
  const found = new Set<string>()
  const first = asText(root.announce)
  if (first) found.add(first)
  const tiers = root["announce-list"]
  if (Array.isArray(tiers)) {
    for (const tier of tiers) {
      for (const url of Array.isArray(tier) ? tier : []) {
        const tracker = asText(url)
        if (tracker) found.add(tracker)
      }
    }
  }
  return [...found].slice(0, MAX_TRACKERS)
}

/** Where the top-level `info` value sits in the file. */
function infoSpan(buf: Uint8Array): { start: number; end: number } {
  if (buf[0] !== 0x64) throw new Error("Not a torrent file")
  let i = 1
  while (buf[i] !== 0x65) {
    const key = decode(buf, i)
    const item = decode(buf, key.end)
    if (asText(key.value) === "info") return { start: key.end, end: item.end }
    i = item.end
  }
  throw new Error("Torrent has no info section")
}

/** Build a magnet link from the bytes of a .torrent file. Throws if they are not one. */
export function magnetFromTorrent(file: Uint8Array, fallbackName = ""): string {
  const root = decode(file, 0).value
  if (typeof root !== "object" || Array.isArray(root) || root instanceof Uint8Array) {
    throw new Error("Not a torrent file")
  }
  const span = infoSpan(file)
  const hash = createHash("sha1").update(file.subarray(span.start, span.end)).digest("hex")
  const info = root.info
  const name =
    typeof info === "object" && !Array.isArray(info) && !(info instanceof Uint8Array)
      ? asText(info.name)
      : undefined
  return magnetFromHash(hash, name || fallbackName, trackers(root))
}

/** Build a magnet link from an info hash that is already known. */
export function magnetFromHash(hash: string, name = "", trackerUrls: string[] = []): string {
  const parts = [`xt=urn:btih:${hash.toLowerCase()}`]
  if (name) parts.push(`dn=${encodeURIComponent(name)}`)
  for (const tracker of trackerUrls) parts.push(`tr=${encodeURIComponent(tracker)}`)
  return `magnet:?${parts.join("&")}`
}
