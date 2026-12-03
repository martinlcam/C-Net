// Low Poly Pets core, by @jeanxcrj (lowpoly-pets.vercel.app), brought into C-Net with
// permission. Typed port of her lowpoly.js; the maths is unchanged.
//
// mask -> silhouette polygon -> points -> triangles -> soft vertex colours. Pure functions on
// plain arrays so they can be tested outside the browser.

export type Point = [number, number]
export type Rgb = [number, number, number]

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

/**
 * The largest blob of the alpha channel, holes filled, as a 0/1 mask. A small blur and
 * threshold first, so the outline isn't pixel-noisy.
 */
export function buildMask(alpha: ArrayLike<number>, w: number, h: number, smooth = 2): Uint8Array {
  let a: Float32Array = new Float32Array(w * h)
  for (let i = 0; i < a.length; i++) a[i] = alpha[i] / 255
  if (smooth > 0) a = boxBlur1(a, w, h, smooth, 2)
  const m = new Uint8Array(w * h)
  for (let i = 0; i < m.length; i++) m[i] = a[i] > 0.5 ? 1 : 0
  keepLargest(m, w, h)
  fillHoles(m, w, h)
  return m
}

function keepLargest(m: Uint8Array, w: number, h: number): void {
  const lab = new Int32Array(w * h)
  const stack: number[] = []
  let best = 0
  let bestSize = 0
  let id = 0
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || lab[s]) continue
    id++
    let size = 0
    stack.push(s)
    lab[s] = id
    while (stack.length > 0) {
      const p = stack.pop() as number
      size++
      const x = p % w
      const y = (p / w) | 0
      if (x > 0 && m[p - 1] && !lab[p - 1]) {
        lab[p - 1] = id
        stack.push(p - 1)
      }
      if (x < w - 1 && m[p + 1] && !lab[p + 1]) {
        lab[p + 1] = id
        stack.push(p + 1)
      }
      if (y > 0 && m[p - w] && !lab[p - w]) {
        lab[p - w] = id
        stack.push(p - w)
      }
      if (y < h - 1 && m[p + w] && !lab[p + w]) {
        lab[p + w] = id
        stack.push(p + w)
      }
    }
    if (size > bestSize) {
      bestSize = size
      best = id
    }
  }
  for (let i = 0; i < m.length; i++) m[i] = lab[i] === best ? 1 : 0
}

function fillHoles(m: Uint8Array, w: number, h: number): void {
  const seen = new Uint8Array(w * h)
  const stack: number[] = []
  const push = (p: number) => {
    if (!m[p] && !seen[p]) {
      seen[p] = 1
      stack.push(p)
    }
  }
  for (let x = 0; x < w; x++) {
    push(x)
    push((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    push(y * w)
    push(y * w + w - 1)
  }
  while (stack.length > 0) {
    const p = stack.pop() as number
    const x = p % w
    const y = (p / w) | 0
    if (x > 0) push(p - 1)
    if (x < w - 1) push(p + 1)
    if (y > 0) push(p - w)
    if (y < h - 1) push(p + w)
  }
  for (let i = 0; i < m.length; i++) if (!m[i] && !seen[i]) m[i] = 1
}

/** Moore-neighbour tracing of the mask's outer boundary. */
export function traceContour(m: ArrayLike<number>, w: number, h: number): Point[] {
  let start = -1
  for (let i = 0; i < m.length; i++)
    if (m[i]) {
      start = i
      break
    }
  if (start < 0) return []
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x]
  // 8 neighbours clockwise starting west
  const dx = [-1, -1, 0, 1, 1, 1, 0, -1]
  const dy = [0, -1, -1, -1, 0, 1, 1, 1]
  const sx = start % w
  const sy = (start / w) | 0
  const pts: Point[] = [[sx, sy]]
  let cx = sx
  let cy = sy
  let dir = 4 // scan order means we arrived moving east (west neighbour is empty)
  for (let guard = 0; guard < w * h * 4; guard++) {
    let found = false
    for (let k = 0; k < 8; k++) {
      const d = (dir + 5 + k) % 8 // start just clockwise of the pixel we came from
      const nx = cx + dx[d]
      const ny = cy + dy[d]
      if (at(nx, ny)) {
        cx = nx
        cy = ny
        dir = d
        found = true
        break
      }
    }
    if (!found) break
    if (cx === sx && cy === sy) break
    pts.push([cx, cy])
  }
  return pts
}

/** Ramer-Douglas-Peucker on a closed ring, split at its two most distant points. */
export function simplifyClosed(pts: Point[], eps: number): Point[] {
  if (pts.length < 4) return pts.slice()
  let a = 0
  let b = 0
  let best = -1
  const step = Math.max(1, (pts.length / 64) | 0)
  for (let i = 0; i < pts.length; i += step) {
    for (let j = 0; j < pts.length; j += step) {
      const d = (pts[i][0] - pts[j][0]) ** 2 + (pts[i][1] - pts[j][1]) ** 2
      if (d > best) {
        best = d
        a = i
        b = j
      }
    }
  }
  if (a > b) [a, b] = [b, a]
  const left = rdp(pts.slice(a, b + 1), eps)
  const right = rdp(pts.slice(b).concat(pts.slice(0, a + 1)), eps)
  return left.slice(0, -1).concat(right.slice(0, -1))
}

function rdp(p: Point[], eps: number): Point[] {
  if (p.length < 3) return p
  const [x1, y1] = p[0]
  const [x2, y2] = p[p.length - 1]
  const L = Math.hypot(x2 - x1, y2 - y1) || 1
  let idx = 0
  let dmax = 0
  for (let i = 1; i < p.length - 1; i++) {
    const d = Math.abs((y2 - y1) * p[i][0] - (x2 - x1) * p[i][1] + x2 * y1 - y2 * x1) / L
    if (d > dmax) {
      dmax = d
      idx = i
    }
  }
  if (dmax <= eps) return [p[0], p[p.length - 1]]
  const l = rdp(p.slice(0, idx + 1), eps)
  const r = rdp(p.slice(idx), eps)
  return l.slice(0, -1).concat(r)
}

/** Separable box blur, `passes` times (three passes is close to a gaussian). */
export function boxBlur1(
  src: ArrayLike<number>,
  w: number,
  h: number,
  radius: number,
  passes = 3
): Float32Array {
  const a = Float32Array.from(src)
  const b = new Float32Array(src.length)
  const r = Math.max(1, Math.round(radius))
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      let acc = 0
      const row = y * w
      for (let x = -r; x <= r; x++) acc += a[row + clamp(x, 0, w - 1)]
      for (let x = 0; x < w; x++) {
        b[row + x] = acc / (2 * r + 1)
        acc += a[row + clamp(x + r + 1, 0, w - 1)] - a[row + clamp(x - r, 0, w - 1)]
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0
      for (let y = -r; y <= r; y++) acc += b[clamp(y, 0, h - 1) * w + x]
      for (let y = 0; y < h; y++) {
        a[y * w + x] = acc / (2 * r + 1)
        acc += b[clamp(y + r + 1, 0, h - 1) * w + x] - b[clamp(y - r, 0, h - 1) * w + x]
      }
    }
  }
  return a
}

function maskedChannels(rgba: ArrayLike<number>, mask: ArrayLike<number>, n: number) {
  const R = new Float32Array(n)
  const G = new Float32Array(n)
  const B = new Float32Array(n)
  const A = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const m = mask[i] ? rgba[i * 4 + 3] / 255 : 0
    R[i] = rgba[i * 4] * m
    G[i] = rgba[i * 4 + 1] * m
    B[i] = rgba[i * 4 + 2] * m
    A[i] = m
  }
  return { R, G, B, A }
}

/**
 * Normalised-convolution colour field: blur(rgb*mask)/blur(mask). Colours near the edge come
 * only from the pet, never from the removed background.
 */
export function softColourField(
  rgba: ArrayLike<number>,
  mask: ArrayLike<number>,
  w: number,
  h: number,
  radius: number
): (x: number, y: number) => Rgb {
  const { R, G, B, A } = maskedChannels(rgba, mask, w * h)
  const r = boxBlur1(R, w, h, radius)
  const g = boxBlur1(G, w, h, radius)
  const b = boxBlur1(B, w, h, radius)
  const a = boxBlur1(A, w, h, radius)
  return (x, y) => {
    const i = clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)
    const k = a[i] > 1e-4 ? 1 / a[i] : 0
    return [r[i] * k, g[i] * k, b[i] * k]
  }
}

/** The same normalised blur baked into an opaque RGBA image (eyes and nose stay soft blobs). */
export function softColourImage(
  rgba: ArrayLike<number>,
  mask: ArrayLike<number>,
  w: number,
  h: number,
  radius: number
): Uint8ClampedArray {
  const n = w * h
  const { R, G, B, A } = maskedChannels(rgba, mask, n)
  const r = boxBlur1(R, w, h, radius)
  const g = boxBlur1(G, w, h, radius)
  const b = boxBlur1(B, w, h, radius)
  const a = boxBlur1(A, w, h, radius)
  // far outside the pet the weights vanish; grow a wide fallback so the rim never goes black
  const wide = Math.max(radius * 6, 12)
  const wr = boxBlur1(R, w, h, wide, 2)
  const wg = boxBlur1(G, w, h, wide, 2)
  const wb = boxBlur1(B, w, h, wide, 2)
  const wa = boxBlur1(A, w, h, wide, 2)
  const out = new Uint8ClampedArray(n * 4)
  for (let i = 0; i < n; i++) {
    const k = a[i] > 0.02 ? 1 / a[i] : 0
    let rr = r[i] * k
    let gg = g[i] * k
    let bb = b[i] * k
    if (!k) {
      const k2 = wa[i] > 1e-5 ? 1 / wa[i] : 0
      rr = wr[i] * k2
      gg = wg[i] * k2
      bb = wb[i] * k2
    }
    out[i * 4] = rr
    out[i * 4 + 1] = gg
    out[i * 4 + 2] = bb
    out[i * 4 + 3] = 255
  }
  return out
}

/** Interior points weighted towards detail (eyes, nose, stripes) and kept apart from each other. */
export function interiorPoints(
  rgba: ArrayLike<number>,
  mask: ArrayLike<number>,
  w: number,
  h: number,
  count: number,
  seed: number,
  detailBias = 0.7
): Point[] {
  const rand = mulberry32(seed)
  const lum = new Float32Array(w * h)
  for (let i = 0; i < lum.length; i++)
    lum[i] = 0.3 * rgba[i * 4] + 0.59 * rgba[i * 4 + 1] + 0.11 * rgba[i * 4 + 2]
  const L = boxBlur1(lum, w, h, Math.max(1, Math.round(Math.min(w, h) / 160)), 2)
  let area = 0
  for (let i = 0; i < mask.length; i++) area += mask[i]
  const dmin = Math.sqrt(area / Math.max(count, 1)) * 0.62
  const cand: number[][] = []
  let gmax = 1e-6
  const step = Math.max(1, Math.round(dmin / 4))
  for (let y = step; y < h - step; y += step)
    for (let x = step; x < w - step; x += step) {
      const i = y * w + x
      if (!mask[i]) continue
      // stay off the silhouette edge, the outline already has its own vertices
      if (!mask[i - step] || !mask[i + step] || !mask[i - step * w] || !mask[i + step * w]) continue
      const g = Math.hypot(L[i + 1] - L[i - 1], L[i + w] - L[i - w])
      gmax = Math.max(gmax, g)
      cand.push([x, y, g])
    }
  for (const c of cand) c[2] = 1 - detailBias + detailBias * Math.sqrt(c[2] / gmax)
  // weighted shuffle, then greedy spacing
  for (const c of cand) c[3] = rand() ** (1 / c[2])
  cand.sort((p, q) => q[3] - p[3])
  const out: Point[] = []
  const cell = dmin
  const grid = new Map<number, Point[]>()
  const key = (gx: number, gy: number) => gx * 100003 + gy
  for (const [x, y] of cand) {
    if (out.length >= count) break
    const gx = Math.floor(x / cell)
    const gy = Math.floor(y / cell)
    let ok = true
    for (let ix = gx - 1; ix <= gx + 1 && ok; ix++)
      for (let iy = gy - 1; iy <= gy + 1 && ok; iy++) {
        const arr = grid.get(key(ix, iy))
        if (!arr) continue
        for (const [px, py] of arr)
          if ((px - x) ** 2 + (py - y) ** 2 < dmin * dmin) {
            ok = false
            break
          }
      }
    if (!ok) continue
    out.push([x + (rand() - 0.5) * step, y + (rand() - 0.5) * step])
    const k = key(gx, gy)
    const list = grid.get(k) ?? []
    list.push([x, y])
    grid.set(k, list)
  }
  return out
}

/** Small seeded random number generator, so the same seed gives the same polygons. */
export function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Subdivide long silhouette edges so big flat sides still get colour variation. */
export function densify(poly: Point[], maxLen: number): Point[] {
  const out: Point[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    out.push(a)
    const n = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxLen)
    for (let k = 1; k <= n; k++)
      out.push([a[0] + ((b[0] - a[0]) * k) / (n + 1), a[1] + ((b[1] - a[1]) * k) / (n + 1)])
  }
  return out
}

export function pointInPoly(x: number, y: number, poly: Point[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function polyArea(poly: Point[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    s += a[0] * b[1] - b[0] * a[1]
  }
  return s / 2
}

/** Colour grade: saturation and contrast around mid grey, plus a brightness lift. */
export function grade([r0, g0, b0]: Rgb, sat: number, con: number, lift: number): Rgb {
  const l = 0.3 * r0 + 0.59 * g0 + 0.11 * b0
  let r = l + (r0 - l) * sat
  let g = l + (g0 - l) * sat
  let b = l + (b0 - l) * sat
  r = (r - 128) * con + 128 + lift
  g = (g - 128) * con + 128 + lift
  b = (b - 128) * con + 128 + lift
  return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)]
}
