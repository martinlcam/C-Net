// Low Poly Pets drawing engine, by @jeanxcrj, brought into C-Net with permission. This is her
// rendering code (WebGL mesh, paint, grain, sticker outline, holo shimmer, exports) moved out
// of the page into functions over a Pet object. Browser-only.

import Delaunator from "delaunator"
import {
  buildMask,
  densify,
  grade,
  interiorPoints,
  mulberry32,
  type Point,
  type Rgb,
  simplifyClosed,
  softColourField,
  softColourImage,
  traceContour,
} from "./core"
import { DEFAULTS, type FacePoints, newId, type Params, type SavedPet, type Stroke } from "./saved"

/** Analysis size: the longest side of the working image. */
export const WORK = 560
/** Render scale over the analysis size. */
export const OUT = 2
export const CARD_SIZE = 190

type Cache = {
  k1?: number
  k2?: string | null
  k3?: number
  k4?: number
  poly?: Point[]
  pts?: Point[]
  tris?: Uint32Array
  field?: (x: number, y: number) => Rgb
  photo?: HTMLCanvasElement
  cols?: Rgb[]
}

export type Pet = {
  id: string
  name: string
  params: Params
  seed: number
  strokes: Stroke[]
  pos: [number, number]
  size: number
  z: number
  ready: boolean
  error?: string
  w: number
  h: number
  photo: Uint8ClampedArray
  alphaEdit: Uint8Array
  cutUndo: Uint8Array[]
  rgba: Uint8ClampedArray
  mask: Uint8Array
  contour: Point[]
  cache: Cache
  /** The rendered pet at OUT scale, transparent around it. */
  canvas: HTMLCanvasElement
  /** Bumped on every render so views know to redraw. */
  rev: number
  /** The vault file holding this board pet, once saved. */
  fileId?: string
  /** A bundled sample that hasn't been changed (and so not saved) yet. */
  sample?: boolean
  /** The face found on the photo: undefined until looked for, null when none was found. */
  face?: FacePoints | null
  /** Face changes this session, so one undo takes back a whole face (see undoPaint). */
  paintUndo: { before: Stroke[]; after: number }[]
}

const empty = () => ({
  w: 0,
  h: 0,
  photo: new Uint8ClampedArray(0),
  alphaEdit: new Uint8Array(0),
  cutUndo: [] as Uint8Array[],
  paintUndo: [] as Pet["paintUndo"],
  rgba: new Uint8ClampedArray(0),
  mask: new Uint8Array(0),
  contour: [] as Point[],
})

/** A pet that is still being cut out; it shows on the board as "Removing background…". */
export function pendingPet(name: string, params: Params): Pet {
  return {
    id: newId(),
    name,
    params: { ...params },
    seed: (Math.random() * 1e9) | 0,
    strokes: [],
    pos: [16, 16],
    size: CARD_SIZE,
    z: 0,
    ready: false,
    ...empty(),
    cache: {},
    canvas: document.createElement("canvas"),
    rev: 0,
  }
}

// ---------- preparing a photo ----------

function toCanvas(img: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  c.getContext("2d")?.drawImage(img, 0, 0, w, h)
  return c
}

/** Share of see-through pixels, to tell an already cut-out PNG from a photo. */
export function alphaShare(bmp: ImageBitmap): number {
  const c = toCanvas(bmp, 96, Math.max(1, Math.round((96 * bmp.height) / bmp.width)))
  const d = c.getContext("2d")?.getImageData(0, 0, c.width, c.height).data
  if (!d) return 0
  let t = 0
  for (let i = 3; i < d.length; i += 4) if (d[i] < 200) t++
  return t / (d.length / 4)
}

function alphaBox(c: HTMLCanvasElement) {
  const d = c.getContext("2d")?.getImageData(0, 0, c.width, c.height).data
  if (!d) return { x: 0, y: 0, w: c.width, h: c.height }
  let x0 = c.width
  let y0 = c.height
  let x1 = 0
  let y1 = 0
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++)
      if (d[(y * c.width + x) * 4 + 3] > 40) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
  if (x1 < x0) return { x: 0, y: 0, w: c.width, h: c.height }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

function grow(b: { x: number; y: number; w: number; h: number }, f: number, W: number, H: number) {
  const mx = b.w * f
  const my = b.h * f
  const x = Math.max(0, b.x - mx)
  const y = Math.max(0, b.y - my)
  return { x, y, w: Math.min(W, b.x + b.w + mx) - x, h: Math.min(H, b.y + b.h + my) - y }
}

/**
 * Crop the cut-out (with room around it to paint back what the remover missed) and the
 * original photo to the working size. Colours always come from the photo; the editable
 * alpha decides what is pet.
 */
export function cropToWork(original: ImageBitmap, cutout: ImageBitmap) {
  const full = toCanvas(cutout, cutout.width, cutout.height)
  const orig = toCanvas(original, cutout.width, cutout.height)
  const box = grow(alphaBox(full), 0.12, cutout.width, cutout.height)
  const s = WORK / Math.max(box.w, box.h)
  const pad = 24
  const w = Math.round(box.w * s) + pad * 2
  const h = Math.round(box.h * s) + pad * 2
  const cv = document.createElement("canvas")
  cv.width = w
  cv.height = h
  const cx = cv.getContext("2d", { willReadFrequently: true })
  if (!cx) throw new Error("This browser can't draw on a canvas")
  cx.imageSmoothingQuality = "high"
  cx.drawImage(full, box.x, box.y, box.w, box.h, pad, pad, w - pad * 2, h - pad * 2)
  const cut = cx.getImageData(0, 0, w, h).data
  cx.clearRect(0, 0, w, h)
  cx.drawImage(orig, box.x, box.y, box.w, box.h, pad, pad, w - pad * 2, h - pad * 2)
  const photo = new Uint8ClampedArray(cx.getImageData(0, 0, w, h).data)
  const alphaEdit = new Uint8Array(w * h)
  for (let i = 0; i < alphaEdit.length; i++) alphaEdit[i] = cut[i * 4 + 3]
  return { w, h, photo, alphaEdit }
}

/** Recompute the mask and outline after the cut-out changed. */
export function rebuildMask(pet: Pet): void {
  const { w, h, photo, alphaEdit } = pet
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = photo[i * 4]
    rgba[i * 4 + 1] = photo[i * 4 + 1]
    rgba[i * 4 + 2] = photo[i * 4 + 2]
    rgba[i * 4 + 3] = alphaEdit[i]
  }
  pet.rgba = rgba
  pet.mask = buildMask(alphaEdit, w, h, 2)
  pet.contour = traceContour(pet.mask, w, h)
  pet.cache = {}
}

// ---------- geometry ----------

function centroid(poly: Point[]): Point {
  let x = 0
  let y = 0
  for (const p of poly) {
    x += p[0]
    y += p[1]
  }
  return [x / poly.length, y / poly.length]
}

function build(pet: Pet): Required<Pick<Cache, "poly" | "pts" | "tris" | "photo" | "cols">> {
  const p = pet.params
  const { w, h } = pet
  const diag = Math.hypot(w, h)
  const c = pet.cache
  const k1 = p.eps
  if (c.k1 !== k1 || !c.poly) {
    c.poly = simplifyClosed(pet.contour, (p.eps / 100) * diag)
    c.k1 = k1
    c.k2 = null
  }
  const k2 = [k1, p.pts, p.bias, pet.seed].join()
  if (c.k2 !== k2 || !c.pts || !c.tris) {
    const ring = densify(c.poly, diag * 0.09)
    const inner = interiorPoints(pet.rgba, pet.mask, w, h, p.pts, pet.seed, p.bias)
    c.pts = ring.concat(inner)
    c.tris = Delaunator.from(c.pts).triangles
    c.k2 = k2
  }
  if (c.k3 !== p.soft || !c.field) {
    c.field = softColourField(pet.rgba, pet.mask, w, h, ((p.soft / 100) * diag) / 2.4)
    c.k3 = p.soft
  }
  if (c.k4 !== p.pblur || !c.photo) {
    const px = softColourImage(
      pet.rgba,
      pet.mask,
      w,
      h,
      Math.max(1, ((p.pblur / 100) * diag) / 2.4)
    )
    const pc = document.createElement("canvas")
    pc.width = w
    pc.height = h
    pc.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(px), w, h), 0, 0)
    c.photo = pc
    c.k4 = p.pblur
  }
  const cen = centroid(c.poly)
  const field = c.field
  c.cols = c.pts.map(([x, y]) =>
    grade(field(x + (cen[0] - x) * 0.03, y + (cen[1] - y) * 0.03), p.sat, p.con, p.lift)
  )
  return { poly: c.poly, pts: c.pts, tris: c.tris, photo: c.photo, cols: c.cols }
}

// ---------- WebGL mesh (colours blend across each triangle) ----------

type Gl = {
  canvas: HTMLCanvasElement
  gl: WebGLRenderingContext
  prog: WebGLProgram
  buf: WebGLBuffer
}
let glState: Gl | null = null

function getGl(): Gl {
  if (glState) return glState
  const canvas = document.createElement("canvas")
  const gl = canvas.getContext("webgl", {
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
    antialias: true,
  })
  if (!gl) throw new Error("This browser has WebGL turned off, which Low Poly Pets needs")
  const vs =
    "attribute vec2 p; attribute vec3 c; uniform vec2 s; varying vec3 v; void main(){ v=c; gl_Position=vec4(p/s*2.0-1.0,0,1); gl_Position.y*=-1.0; }"
  const fs = "precision mediump float; varying vec3 v; void main(){ gl_FragColor=vec4(v,1); }"
  const mk = (t: number, s: string) => {
    const sh = gl.createShader(t) as WebGLShader
    gl.shaderSource(sh, s)
    gl.compileShader(sh)
    return sh
  }
  const prog = gl.createProgram() as WebGLProgram
  gl.attachShader(prog, mk(gl.VERTEX_SHADER, vs))
  gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, fs))
  gl.linkProgram(prog)
  glState = { canvas, gl, prog, buf: gl.createBuffer() as WebGLBuffer }
  return glState
}

function drawMesh(pts: Point[], tris: Uint32Array, cols: Rgb[], w: number, h: number) {
  const { canvas, gl, prog, buf } = getGl()
  canvas.width = w * OUT
  canvas.height = h * OUT
  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  const n = tris.length
  const data = new Float32Array(n * 5)
  for (let i = 0; i < n; i++) {
    const v = tris[i]
    const [x, y] = pts[v]
    const col = cols[v]
    data.set([x, y, col[0] / 255, col[1] / 255, col[2] / 255], i * 5)
  }
  // biome-ignore lint/correctness/useHookAtTopLevel: WebGL's useProgram, not a React hook
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
  const ap = gl.getAttribLocation(prog, "p")
  const ac = gl.getAttribLocation(prog, "c")
  gl.enableVertexAttribArray(ap)
  gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 20, 0)
  gl.enableVertexAttribArray(ac)
  gl.vertexAttribPointer(ac, 3, gl.FLOAT, false, 20, 8)
  gl.uniform2f(gl.getUniformLocation(prog, "s"), w, h)
  gl.drawArrays(gl.TRIANGLES, 0, n)
  return canvas
}

// ---------- paint layer ----------

// iPhone Safari ignores ctx.filter, so soft strokes are blurred by hand there. iOS browsers
// (all WebKit, including in-app views) and desktop Safari get the hand-made blur.
let canvasFilter: boolean | null = null
function hasCanvasFilter(): boolean {
  if (canvasFilter !== null) return canvasFilter
  const ua = navigator.userAgent
  const webkitOnly =
    /iPhone|iPad|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ||
    (/AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua))
  canvasFilter = false
  if (!webkitOnly) {
    try {
      const c = document.createElement("canvas")
      c.width = c.height = 9
      const x = c.getContext("2d") as CanvasRenderingContext2D
      x.filter = "blur(2px)"
      x.fillRect(4, 4, 1, 1)
      canvasFilter = x.getImageData(1, 4, 1, 1).data[3] > 0
    } catch {
      canvasFilter = false
    }
  }
  return canvasFilter
}

function strokePath(x: CanvasRenderingContext2D, s: Stroke, S: number) {
  x.strokeStyle = s.color
  x.fillStyle = s.color
  x.lineWidth = s.size * S
  x.beginPath()
  if (s.pts.length === 1) {
    x.arc(s.pts[0][0] * S, s.pts[0][1] * S, (s.size * S) / 2, 0, Math.PI * 2)
    x.fill()
  } else {
    for (const [i, [px, py]] of s.pts.entries()) {
      if (i) x.lineTo(px * S, py * S)
      else x.moveTo(px * S, py * S)
    }
    x.stroke()
  }
}

let colourProbe: HTMLCanvasElement | null = null
function parseColor(c: string): [number, number, number, number] {
  colourProbe ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 })
  const x = colourProbe.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D
  x.clearRect(0, 0, 1, 1)
  x.fillStyle = "#000"
  x.fillStyle = c
  x.fillRect(0, 0, 1, 1)
  const d = x.getImageData(0, 0, 1, 1).data
  return d[3]
    ? [
        Math.round((d[0] * 255) / d[3]),
        Math.round((d[1] * 255) / d[3]),
        Math.round((d[2] * 255) / d[3]),
        d[3],
      ]
    : [0, 0, 0, 0]
}

/** Three box passes on the alpha channel only, close to a gaussian. */
function boxBlurAlpha(a: Uint8ClampedArray, w: number, h: number, r: number) {
  const t = new Float32Array(w * h)
  const src = Float32Array.from(a)
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      let acc = 0
      const o = y * w
      for (let i = -r; i <= r; i++) acc += src[o + Math.min(w - 1, Math.max(0, i))]
      for (let x = 0; x < w; x++) {
        t[o + x] = acc / (2 * r + 1)
        acc += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0
      for (let i = -r; i <= r; i++) acc += t[Math.min(h - 1, Math.max(0, i)) * w + x]
      for (let y = 0; y < h; y++) {
        src[y * w + x] = acc / (2 * r + 1)
        acc += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]
      }
    }
  }
  return src
}

const softCanvas = () => document.createElement("canvas")
let softC: HTMLCanvasElement | null = null
function softStroke(s: Stroke, S: number, W: number, H: number): HTMLCanvasElement {
  softC ??= softCanvas()
  const sig = s.soft * S
  const r = Math.max(1, Math.round(sig))
  const pad = Math.ceil((s.size * S) / 2 + sig * 3 + 2)
  let x0 = 1e9
  let y0 = 1e9
  let x1 = -1e9
  let y1 = -1e9
  for (const [px, py] of s.pts) {
    x0 = Math.min(x0, px * S)
    y0 = Math.min(y0, py * S)
    x1 = Math.max(x1, px * S)
    y1 = Math.max(y1, py * S)
  }
  x0 = Math.max(0, Math.floor(x0 - pad))
  y0 = Math.max(0, Math.floor(y0 - pad))
  x1 = Math.min(W, Math.ceil(x1 + pad))
  y1 = Math.min(H, Math.ceil(y1 + pad))
  softC.width = W
  softC.height = H
  const x = softC.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D
  const bw = x1 - x0
  const bh = y1 - y0
  if (bw <= 0 || bh <= 0) return softC
  x.save()
  x.lineCap = "round"
  x.lineJoin = "round"
  strokePath(x, { ...s, color: "#000" }, S)
  x.restore()
  const img = x.getImageData(x0, y0, bw, bh)
  const d = img.data
  const a = new Uint8ClampedArray(bw * bh)
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]
  const b = boxBlurAlpha(a, bw, bh, r)
  // the stroke was drawn as an opaque shape, so scale by the colour's own alpha
  const [R, G, B, A] = parseColor(s.color)
  for (let i = 0; i < a.length; i++) {
    d[i * 4] = R
    d[i * 4 + 1] = G
    d[i * 4 + 2] = B
    d[i * 4 + 3] = (b[i] * A) / 255
  }
  x.putImageData(img, x0, y0)
  return softC
}

let paintC: HTMLCanvasElement | null = null
function drawPaint(pet: Pet, S: number): HTMLCanvasElement {
  paintC ??= document.createElement("canvas")
  paintC.width = pet.w * S
  paintC.height = pet.h * S
  const x = paintC.getContext("2d") as CanvasRenderingContext2D
  x.lineCap = "round"
  x.lineJoin = "round"
  const filter = hasCanvasFilter()
  for (const s of pet.strokes) {
    x.save()
    x.globalCompositeOperation = s.erase ? "destination-out" : "source-over"
    if (s.soft && !filter) {
      x.drawImage(softStroke(s, S, paintC.width, paintC.height), 0, 0)
      x.restore()
      continue
    }
    x.filter = s.soft ? `blur(${s.soft * S}px)` : "none"
    strokePath(x, s, S)
    x.restore()
  }
  return paintC
}

// ---------- grain ----------

let grain: HTMLCanvasElement | null = null
function grainTile(): HTMLCanvasElement {
  if (grain) return grain
  const g = document.createElement("canvas")
  g.width = g.height = 256
  const gx = g.getContext("2d") as CanvasRenderingContext2D
  const d = gx.createImageData(256, 256)
  const r = mulberry32(42)
  for (let i = 0; i < 256 * 256; i++) {
    const v = 128 + (r() + r() + r() - 1.5) * 120
    d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v
    d.data[i * 4 + 3] = 255
  }
  gx.putImageData(d, 0, 0)
  grain = g
  return g
}

// ---------- render ----------

/** Draw the pet into pet.canvas from its photo, cut-out, settings and paint. */
export function render(pet: Pet): void {
  if (!pet.ready) return
  const c = build(pet)
  const { w, h } = pet
  const S = OUT
  const p = pet.params
  const mesh = drawMesh(c.pts, c.tris, c.cols, w, h)
  const cv = pet.canvas
  cv.width = w * S
  cv.height = h * S
  const x = cv.getContext("2d") as CanvasRenderingContext2D
  x.clearRect(0, 0, cv.width, cv.height)
  const path = new Path2D()
  for (const [i, [px, py]] of c.poly.entries()) {
    if (i) path.lineTo(px * S, py * S)
    else path.moveTo(px * S, py * S)
  }
  path.closePath()
  if (p.border) {
    x.save()
    x.lineJoin = "miter"
    x.miterLimit = 3
    x.lineWidth = p.border * S
    x.strokeStyle = "#fff"
    x.fillStyle = "#fff"
    x.stroke(path)
    x.fill(path)
    x.restore()
  }
  x.save()
  x.clip(path)
  x.drawImage(mesh, 0, 0)
  if (p.photo > 0) {
    // a soft photo layer keeps the face readable
    x.globalAlpha = p.photo
    x.filter = `saturate(${p.sat}) contrast(${p.con}) brightness(${1 + p.lift / 255})`
    x.imageSmoothingQuality = "high"
    x.drawImage(c.photo, 0, 0, w * S, h * S)
    x.filter = "none"
    x.globalAlpha = 1
  }
  if (pet.strokes.length > 0) x.drawImage(drawPaint(pet, S), 0, 0)
  x.restore()
  if (p.grain > 0) {
    // fine film grain on the pet only (overlay keeps the white border clean)
    x.save()
    x.clip(path)
    x.globalCompositeOperation = "overlay"
    x.globalAlpha = p.grain * 0.6
    const pattern = x.createPattern(grainTile(), "repeat")
    if (pattern) x.fillStyle = pattern
    x.fillRect(0, 0, cv.width, cv.height)
    x.restore()
  }
  pet.rev++
}

/** The photo with the removed area dimmed and tinted, so you can see what to keep. */
export function drawCutView(pet: Pet, out: HTMLCanvasElement): void {
  const { w, h, photo, alphaEdit } = pet
  out.width = w
  out.height = h
  const img = new ImageData(w, h)
  const d = img.data
  for (let i = 0; i < w * h; i++) {
    const k = alphaEdit[i] / 255
    const r = photo[i * 4]
    const g = photo[i * 4 + 1]
    const b = photo[i * 4 + 2]
    d[i * 4] = r * k + (r * 0.35 + 255 * 0.25) * (1 - k)
    d[i * 4 + 1] = g * k + (g * 0.35 + 60 * 0.25) * (1 - k)
    d[i * 4 + 2] = b * k + (b * 0.35 + 110 * 0.25) * (1 - k)
    d[i * 4 + 3] = 255
  }
  out.getContext("2d")?.putImageData(img, 0, 0)
}

/** Paint the cut-out: keep (255) or remove (0) inside a circle at work coordinates. */
export function stampCut(pet: Pet, cx: number, cy: number, r: number, keep: boolean): void {
  const v = keep ? 255 : 0
  const { w, h, alphaEdit } = pet
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y++)
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) alphaEdit[y * w + x] = v
}

export function drawPhoto(pet: Pet, out: HTMLCanvasElement): void {
  out.width = pet.w
  out.height = pet.h
  out
    .getContext("2d")
    ?.putImageData(new ImageData(new Uint8ClampedArray(pet.photo), pet.w, pet.h), 0, 0)
}

// ---------- sticker preview ----------

/** A white rounded outline: stamps of a white copy of the silhouette around a circle. */
export function outlined(src: HTMLCanvasElement, r: number): HTMLCanvasElement {
  const pad = Math.ceil(r) + 24
  const o = document.createElement("canvas")
  o.width = src.width + pad * 2
  o.height = src.height + pad * 2
  const x = o.getContext("2d") as CanvasRenderingContext2D
  const white = document.createElement("canvas")
  white.width = src.width
  white.height = src.height
  const wx = white.getContext("2d") as CanvasRenderingContext2D
  wx.drawImage(src, 0, 0)
  wx.globalCompositeOperation = "source-in"
  wx.fillStyle = "#fff"
  wx.fillRect(0, 0, src.width, src.height)
  for (let a = 0; a < 48; a++) {
    const t = (a / 48) * Math.PI * 2
    x.drawImage(white, pad + Math.cos(t) * r, pad + Math.sin(t) * r)
  }
  for (let k = 1; k < 4; k++)
    for (let a = 0; a < 24; a++) {
      const t = (a / 24) * Math.PI * 2
      x.drawImage(white, pad + (Math.cos(t) * r * k) / 4, pad + (Math.sin(t) * r * k) / 4)
    }
  x.drawImage(src, pad, pad)
  return o
}

function hsl(h: number, s: number, l: number): Rgb {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return [f(0), f(8), f(4)]
}

type Cells = {
  w: number
  h: number
  pts: number[][]
  id: Uint16Array
  cv: HTMLCanvasElement
  img: ImageData
}
let cells: Cells | null = null

/** The iridescent "shiny" layer: crystal cells whose rainbow shifts with the pointer. */
function crystal(w: number, h: number, scale: number, tilt: [number, number]): HTMLCanvasElement {
  if (!cells || cells.w !== w || cells.h !== h) {
    const r = mulberry32(7)
    const cs = Math.max(3, Math.round(5 * scale))
    const gw = Math.ceil(w / cs) + 2
    const gh = Math.ceil(h / cs) + 2
    const pts: number[][] = []
    for (let j = 0; j < gh; j++)
      for (let i = 0; i < gw; i++)
        pts.push([(i - 1 + r()) * cs, (j - 1 + r()) * cs, r() * Math.PI * 2, r()])
    const id = new Uint16Array(w * h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const gi = Math.floor(x / cs) + 1
        const gj = Math.floor(y / cs) + 1
        let best = 1e9
        let bi = 0
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const k = (gj + dj) * gw + gi + di
            const p = pts[k]
            if (!p) continue
            const d = (p[0] - x) ** 2 + (p[1] - y) ** 2
            if (d < best) {
              best = d
              bi = k
            }
          }
        id[y * w + x] = bi
      }
    const cv = document.createElement("canvas")
    cv.width = w
    cv.height = h
    cells = {
      w,
      h,
      pts,
      id,
      cv,
      img: (cv.getContext("2d") as CanvasRenderingContext2D).createImageData(w, h),
    }
  }
  const { pts, id, img, cv } = cells
  const d = img.data
  const [tx, ty] = tilt
  const cols = pts.map(([px, py, ang, rnd]) => {
    // iOS-style holo: a big soft rainbow wash (pink top, yellow middle, aqua bottom) that slides
    // with the tilt, broken into fine facets; most facets faint, a few catch the light brightly
    const t =
      (py / h) * 0.85 + (px / w) * 0.15 + (tx - 0.5) * 0.6 + (ty - 0.5) * 0.3 + (rnd - 0.5) * 0.12
    const hue = (((340 + t * 220) % 360) + 360) % 360
    const [r, g, b] = hsl(hue, 1, 0.72)
    const glint = (0.5 + 0.5 * Math.cos(ang * 3 + tx * 9 + ty * 5)) ** 6
    return [r, g, b, 55 + 75 * rnd + 125 * glint]
  })
  for (let i = 0; i < id.length; i++) {
    const c = cols[id[i]]
    d[i * 4] = c[0]
    d[i * 4 + 1] = c[1]
    d[i * 4 + 2] = c[2]
    d[i * 4 + 3] = c[3]
  }
  cv.getContext("2d")?.putImageData(img, 0, 0)
  return cv
}

/** Draw the iMessage-style sticker preview into `out` (its CSS size is up to the caller). */
export function drawSticker(
  pet: Pet,
  out: HTMLCanvasElement,
  shiny: boolean,
  tilt: [number, number]
): void {
  const base = trimmed(pet)
  const k = 700 / Math.max(base.width, base.height) // preview size keeps the shimmer fast
  const small = document.createElement("canvas")
  small.width = Math.round(base.width * k)
  small.height = Math.round(base.height * k)
  small.getContext("2d")?.drawImage(base, 0, 0, small.width, small.height)
  const art = outlined(small, 16)
  out.width = art.width + 40
  out.height = art.height + 40
  const x = out.getContext("2d") as CanvasRenderingContext2D
  x.clearRect(0, 0, out.width, out.height)
  x.save()
  x.shadowColor = "rgba(0,0,0,.10)"
  x.shadowBlur = 1.5
  x.shadowOffsetX = 1
  x.shadowOffsetY = 7
  x.drawImage(art, 20, 20)
  x.restore()
  if (shiny) {
    // the shimmer masked to the sticker, then screened on top so the pet stays visible
    const layer = document.createElement("canvas")
    layer.width = art.width
    layer.height = art.height
    const lx = layer.getContext("2d") as CanvasRenderingContext2D
    lx.drawImage(crystal(art.width, art.height, art.width / 700, tilt), 0, 0)
    lx.globalCompositeOperation = "destination-in"
    lx.drawImage(art, 0, 0)
    // a light normal pass tints the white border; a screen pass adds sparkle
    x.save()
    x.globalAlpha = 0.5
    x.drawImage(layer, 20, 20)
    x.globalCompositeOperation = "screen"
    x.globalAlpha = 0.55
    x.drawImage(layer, 20, 20)
    x.restore()
  }
}

// ---------- exports ----------

/** The rendered pet cropped to its silhouette (plus border). */
export function trimmed(pet: Pet): HTMLCanvasElement {
  const poly = pet.cache.poly ?? []
  const S = OUT
  const m = (pet.params.border || 0) * S + 4
  let x0 = 1e9
  let y0 = 1e9
  let x1 = -1e9
  let y1 = -1e9
  for (const [x, y] of poly) {
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }
  const sx = Math.max(0, x0 * S - m)
  const sy = Math.max(0, y0 * S - m)
  const sw = Math.min(pet.canvas.width, x1 * S + m) - sx
  const sh = Math.min(pet.canvas.height, y1 * S + m) - sy
  const o = document.createElement("canvas")
  o.width = Math.max(1, Math.round(sw))
  o.height = Math.max(1, Math.round(sh))
  o.getContext("2d")?.drawImage(pet.canvas, sx, sy, sw, sh, 0, 0, sw, sh)
  return o
}

export function thumb(pet: Pet): string {
  const t = trimmed(pet)
  const k = 120 / Math.max(t.width, t.height)
  const c = document.createElement("canvas")
  c.width = t.width * k
  c.height = t.height * k
  c.getContext("2d")?.drawImage(t, 0, 0, c.width, c.height)
  return c.toDataURL("image/png")
}

export function withBackground(c: HTMLCanvasElement, colour: string | null): HTMLCanvasElement {
  if (!colour) return c
  const o = document.createElement("canvas")
  o.width = c.width
  o.height = c.height
  const x = o.getContext("2d") as CanvasRenderingContext2D
  x.fillStyle = colour
  x.fillRect(0, 0, o.width, o.height)
  x.drawImage(c, 0, 0)
  return o
}

/** Save a canvas as a PNG through the browser's download. */
export function downloadPng(canvas: HTMLCanvasElement, name: string): void {
  canvas.toBlob((b) => {
    if (!b) return
    const a = document.createElement("a")
    a.href = URL.createObjectURL(b)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }, "image/png")
}

/** Where a pet's picture sits inside its board card: centred, at most 84% of the card. */
export function pictureRect(pet: Pet): { x: number; y: number; w: number; h: number } {
  const box = pet.size * 0.84
  const k = Math.min(box / pet.canvas.width, box / pet.canvas.height)
  const w = pet.canvas.width * k
  const h = pet.canvas.height * k
  return { x: pet.pos[0] + (pet.size - w) / 2, y: pet.pos[1] + (pet.size - h) / 2, w, h }
}

/** The board exactly as laid out, at 4x, cropped to the stickers. */
export function sheet(pets: Pet[]): HTMLCanvasElement {
  const K = 4
  const ready = pets.filter((p) => p.ready).sort((a, b) => a.z - b.z)
  const rects = ready.map((p) => ({ pet: p, ...pictureRect(p) }))
  let x0 = 1e9
  let y0 = 1e9
  let x1 = -1e9
  let y1 = -1e9
  for (const r of rects) {
    x0 = Math.min(x0, r.x)
    y0 = Math.min(y0, r.y)
    x1 = Math.max(x1, r.x + r.w)
    y1 = Math.max(y1, r.y + r.h)
  }
  const m = 24
  const o = document.createElement("canvas")
  o.width = Math.max(1, (x1 - x0 + m * 2) * K)
  o.height = Math.max(1, (y1 - y0 + m * 2) * K)
  const x = o.getContext("2d") as CanvasRenderingContext2D
  x.imageSmoothingQuality = "high"
  for (const r of rects)
    x.drawImage(r.pet.canvas, (r.x - x0 + m) * K, (r.y - y0 + m) * K, r.w * K, r.h * K)
  return o
}

/** Pets from the same photo with the same settings count as duplicates. */
export function petKey(pet: Pet): string {
  let h = pet.w * 31 + pet.h
  for (let i = 0; i < pet.photo.length; i += 997) h = (h * 33 + pet.photo[i]) % 2147483647
  return `${h}|${JSON.stringify(pet.params)}|${pet.strokes.length}`
}

// ---------- saving and loading ----------

function rgbaToPng(w: number, h: number, data: Uint8ClampedArray): string {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  c.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0)
  return c.toDataURL("image/png")
}

function maskToPng(w: number, h: number, a: Uint8Array): string {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = a[i]
    d[i * 4 + 3] = 255
  }
  return rgbaToPng(w, h, d)
}

function pngToData(url: string, w: number, h: number): Promise<Uint8ClampedArray> {
  return new Promise((resolve, reject) => {
    const im = new Image()
    im.onload = () => {
      const c = document.createElement("canvas")
      c.width = w
      c.height = h
      const x = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D
      x.drawImage(im, 0, 0)
      resolve(x.getImageData(0, 0, w, h).data)
    }
    im.onerror = () => reject(new Error("A saved pet's picture could not be read"))
    im.src = url
  })
}

/** The saved form of a board pet or a version. */
export function toSaved(pet: Pet, extra: Partial<SavedPet> = {}): SavedPet {
  return {
    id: pet.id,
    name: pet.name,
    created: Date.now(),
    w: pet.w,
    h: pet.h,
    params: { ...pet.params },
    strokes: structuredClone(pet.strokes),
    seed: pet.seed,
    photo: rgbaToPng(pet.w, pet.h, pet.photo),
    alpha: maskToPng(pet.w, pet.h, pet.alphaEdit),
    pos: pet.pos,
    size: pet.size,
    z: pet.z,
    face: pet.face,
    ...extra,
  }
}

/** Turn a saved pet back into a ready, rendered board pet. */
export async function fromSaved(saved: SavedPet, id = saved.petId ?? saved.id): Promise<Pet> {
  const [photo, m] = await Promise.all([
    pngToData(saved.photo, saved.w, saved.h),
    pngToData(saved.alpha, saved.w, saved.h),
  ])
  const alphaEdit = new Uint8Array(saved.w * saved.h)
  for (let i = 0; i < alphaEdit.length; i++) alphaEdit[i] = m[i * 4]
  const pet: Pet = {
    id,
    name: saved.name.replace(/ v\d+$/, ""),
    params: { ...DEFAULTS, ...saved.params },
    seed: saved.seed,
    strokes: structuredClone(saved.strokes),
    pos: saved.pos ?? [16, 16],
    size: saved.size ?? CARD_SIZE,
    z: saved.z ?? 0,
    ready: true,
    ...empty(),
    w: saved.w,
    h: saved.h,
    photo: new Uint8ClampedArray(photo),
    alphaEdit,
    face: saved.face,
    cache: {},
    canvas: document.createElement("canvas"),
    rev: 0,
  }
  rebuildMask(pet)
  render(pet)
  return pet
}

/** Put a saved version's look back into an existing pet (no new copy). */
export async function restoreInto(pet: Pet, saved: SavedPet): Promise<void> {
  const fresh = await fromSaved(saved, pet.id)
  Object.assign(pet, {
    params: fresh.params,
    seed: fresh.seed,
    strokes: fresh.strokes,
    w: fresh.w,
    h: fresh.h,
    photo: fresh.photo,
    alphaEdit: fresh.alphaEdit,
    face: fresh.face,
    cutUndo: [],
    paintUndo: [],
    rgba: fresh.rgba,
    mask: fresh.mask,
    contour: fresh.contour,
    cache: fresh.cache,
  })
  render(pet)
}
