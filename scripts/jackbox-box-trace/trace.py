"""Traces one shelf box's face from a game's own art (Steam's, or Jackbox's site's): the cover's
artwork behind, made calm, and the title logo on top, cut into its own pieces (lines, wordmark,
number) and laid along the spine as large as the face allows, all flattened and traced to one SVG.

    venv/bin/python -I trace.py <art folder> <out folder> [box ...]

boxes.json says, for each box, which pictures, where to cut and how; README.md says what each
setting does. Writes <box>.svg into the out folder, <box>.png beside it for looking at, and the
colours the page needs to meta.json.
"""
import json, os, sys, gzip
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi
from scipy.cluster.vq import kmeans2

HERE = os.path.dirname(os.path.abspath(__file__))
# The console's own tracer (vtracer, spline mode, the same settings), so the two look alike.
sys.path.insert(0, os.path.join(HERE, '..', 'jackbox-console-trace'))
from vt import trace  # noqa: E402
S = 4  # as vt.py: labels are made on a grid this many times finer than the picture


def hexrgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


def palette(px, k, seed):
    """k flat colours for these pixels (k-means, seeded so a rerun gives the same)."""
    rng = np.random.default_rng(seed)
    if len(px) > 60000:
        px = px[rng.choice(len(px), 60000, replace=False)]
    np.random.seed(seed)
    pal, _ = kmeans2(px.astype(float), k, minit='++', seed=seed, iter=30)
    return np.unique(np.clip(np.round(pal), 0, 255).astype(int), axis=0)


def nearest(img, pal):
    d = ((img[:, :, None, :].astype(int) - pal[None, None]) ** 2).sum(3)
    return d.argmin(2).astype(np.uint8)


def mode(lab, n, size, where=None):
    out = lab.copy(); best = np.zeros(lab.shape, np.float32)
    for k in range(n):
        c = ndi.uniform_filter((lab == k).astype(np.float32), size)
        u = c > best; best = np.where(u, c, best); out[u] = k
    if where is not None:
        out = np.where(where, out, lab)
    return out


def despeck(lab, n, minpx, where=None):
    """Islands under minpx (at S times) take the colour round them (inside `where` only)."""
    for _ in range(2):
        for k in range(n):
            m = lab == k
            if where is not None: m &= where
            cc, cnt = ndi.label(m)
            if cnt == 0: continue
            sz = ndi.sum(m, cc, range(1, cnt + 1))
            small = np.isin(cc, np.where(sz < minpx)[0] + 1)
            if small.any():
                keep = ~small if where is None else (~small & where)
                idx = ndi.distance_transform_edt(~keep, return_distances=False, return_indices=True)
                lab[small] = lab[idx[0][small], idx[1][small]]
    return lab


def clean_mask(mask, minpx):
    """No island of the logo, and no hole in it, under minpx (at S times)."""
    for want in (True, False):
        cc, cnt = ndi.label(mask == want)
        if cnt:
            sz = ndi.sum(mask == want, cc, range(1, cnt + 1))
            mask[np.isin(cc, np.where(sz < minpx)[0] + 1)] = not want
    return mask


def backdrop(spec, art, W, L):
    """The cover's artwork behind the title: a strip of it turned with the box, blurred hard, made
    quiet (`mute` towards its own average, `dim` towards black, `lift` towards white) and
    flattened to a few large shapes. With `plain`, only the strip's commonest colour is kept, as a
    soft run from lighter at one end to darker at the other. Labels at S."""
    b = spec['back']
    im = Image.open(os.path.join(art, b['source'])).convert('RGB')
    x, y, w = b['cut']
    h = round(w * W / L)  # the face's shape, before the turn
    im = im.crop((x, y, x + w, y + h))
    if b.get('turn', True):
        im = im.rotate(-90, expand=True)
    im = im.resize((W, L), Image.LANCZOS).filter(ImageFilter.GaussianBlur(b.get('blur', 6)))
    a = np.array(im).astype(float)
    k = b.get('colours', 4)
    if 'plain' in b:
        main = palette(a.reshape(-1, 3), 3, 1)
        lab = nearest(a[None].reshape(1, -1, 3).astype(np.uint8), main).ravel()
        c = main[np.bincount(lab, minlength=len(main)).argmax()].astype(float)
        c = hexrgb(b['plain']) if isinstance(b['plain'], str) else c
        t = np.linspace(1, -1, L)[:, None, None] * b.get('swing', 0.12)
        a = np.clip(c[None, None] * (1 + t) + np.zeros((L, W, 3)), 0, 255)
    mute = b.get('mute', 0.45)
    a = a * (1 - mute) + a.reshape(-1, 3).mean(0) * mute
    a = a * (1 - b.get('dim', 0.3))
    a = a + (255 - a) * b.get('lift', 0)
    pal = palette(a.reshape(-1, 3), k, 1)
    big = np.array(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((W * S, L * S), Image.BICUBIC))
    lab = nearest(big, pal)
    lab = mode(lab, len(pal), 17)
    lab = despeck(lab, len(pal), b.get('speck', 4000))
    return pal, lab


def source(g, art):
    """The logo picture, cut (`crop`) and made see-through where it is not the title: `key` takes
    out a flat ground (with `holes`, the ground inside the lettering stays), `keep` keeps only
    pixels near the colours it lists. RGBA, as floats."""
    im = Image.open(os.path.join(art, g['source'])).convert('RGBA')
    if 'crop' in g:
        x, y, w, h = g['crop']
        im = im.crop((x, y, x + w, y + h))
    a = np.array(im).astype(float)
    if 'key' in g:  # a title on a flat ground in a cover: that ground becomes see-through
        key, tol = hexrgb(g['key'][0]), g['key'][1]
        d = np.sqrt(((a[:, :, :3] - key) ** 2).sum(2))
        alpha = np.clip((d - tol) / tol, 0, 1)
        if g.get('holes'):  # the ground inside the lettering stays, as the cover has it
            alpha = np.maximum(alpha, ndi.binary_fill_holes(alpha > 0.5))
        a[:, :, 3] = alpha * 255
    if 'keep' in g:
        a[:, :, 3] *= near(a, g['keep'])
    return a


def near(a, colours):
    """How near each pixel is to one of these [colour, tolerance] pairs: 1 within the tolerance,
    falling to 0 at half as far again."""
    best = np.zeros(a.shape[:2])
    for hx, tol in colours:
        d = np.sqrt(((a[:, :, :3] - hexrgb(hx)) ** 2).sum(2))
        best = np.maximum(best, np.clip(1 - (d - tol) / (tol / 2), 0, 1))
    return best


def region(p, shape):
    """The part of the logo a piece takes, as a mask: `box` [x0, y0, x1, y1] or `poly` [[x, y]...];
    with neither, all of it."""
    if 'box' not in p and 'poly' not in p:
        return np.ones(shape, bool)
    pts = p.get('poly') or [(p['box'][0], p['box'][1]), (p['box'][2], p['box'][1]),
                            (p['box'][2], p['box'][3]), (p['box'][0], p['box'][3])]
    m = Image.new('L', (shape[1], shape[0]), 0)
    ImageDraw.Draw(m).polygon([tuple(q) for q in pts], fill=1)
    return np.array(m).astype(bool)


def piece(p, a):
    """One piece of the logo, as it is in the art: only cut out and, with `rotate` (degrees,
    anticlockwise), straightened. With `whole`, every shape whose middle lies in the region comes
    whole, edge and glow and all, though it reach outside; else the region's pixels. `keep` and
    `lum` [low, high] keep only pixels of those colours or that lightness. `clear` takes out what
    another piece of that lightness lays over this one, and `mend` (px) closes the notches left where another piece lay over this one with this piece's own nearest colour.
    `fill` keeps what the kept colours enclose as the art has it, and `rim` (px) the dark art
    that near what was kept (inside the region): the piece's own outline."""
    r = region(p, a.shape[:2])
    alpha = a[:, :, 3] / 255
    if 'keep' in p:
        alpha = alpha * near(a, p['keep'])
    if 'lum' in p:
        y = a[:, :, :3] @ np.array([0.299, 0.587, 0.114])
        lo, hi = p['lum']
        alpha = alpha * np.clip(np.minimum(y - lo, hi - y) / 12 + 0.5, 0, 1)
    if 'clear' in p:  # another piece's colour lying over this one: take it out, a little wider
        y = a[:, :, :3] @ np.array([0.299, 0.587, 0.114])
        lo, hi = p['clear']['lum']
        over = (y >= lo) & (y <= hi) & (a[:, :, 3] > 127)
        over = ndi.binary_dilation(ndi.binary_closing(over, iterations=3), iterations=p['clear'].get('grow', 3))
        alpha = alpha * ~over
    if p.get('whole', True) and ('box' in p or 'poly' in p):
        core = alpha > 0.3
        cc, n = ndi.label(core, np.ones((3, 3)))
        if n:
            ys, xs = np.nonzero(core)
            cy = ndi.mean(ys, cc[core], range(1, n + 1)); cx = ndi.mean(xs, cc[core], range(1, n + 1))
            ins = np.array([r[int(round(y)), int(round(x))] for y, x in zip(cy, cx)])
            dist, idx = ndi.distance_transform_edt(cc == 0, return_indices=True)
            near_lab = cc[idx[0], idx[1]]
            took = np.concatenate([[False], ins])[near_lab] & (dist <= p.get('reach', 8))
        else:
            took = np.zeros(core.shape, bool)
    else:
        took = r
    b = a.copy()
    b[:, :, 3] = alpha * took * 255
    if p.get('fill'):  # what the kept colours enclose (a ribbon's lettering) comes as the art has it
        mine = b[:, :, 3] > 127
        inside = ndi.binary_fill_holes(mine) & ~mine
        b[inside, 3] = a[inside, 3]
    if 'rim' in p:  # the piece's own outline: dark art within `rim` px of what was kept
        mine = b[:, :, 3] > 127
        y = a[:, :, :3] @ np.array([0.299, 0.587, 0.114])
        edge = ndi.binary_dilation(mine, iterations=p['rim']) & ~mine & (y < 70) & (a[:, :, 3] > 127) & r
        b[edge, 3] = a[edge, 3]
    if 'mend' in p:
        mine = b[:, :, 3] > 127
        rad = p['mend']
        yy, xx = np.mgrid[-rad:rad + 1, -rad:rad + 1]
        gap = ndi.binary_closing(mine, (xx ** 2 + yy ** 2) <= rad * rad) & ~mine & (a[:, :, 3] > 127) & r
        idx = ndi.distance_transform_edt(~mine, return_distances=False, return_indices=True)
        b[gap, :3] = b[idx[0][gap], idx[1][gap], :3]
        b[gap, 3] = 255
    im = Image.fromarray(np.clip(b, 0, 255).astype(np.uint8), 'RGBA')
    im = im.crop(Image.fromarray(((b[:, :, 3] > 40) * 255).astype(np.uint8)).getbbox())
    if p.get('rotate'):
        im = im.rotate(p['rotate'], Image.BICUBIC, expand=True)
        im = im.crop(Image.fromarray(((np.array(im)[:, :, 3] > 40) * 255).astype(np.uint8)).getbbox())
    if p.get('upright'):  # stands upright on the box: a quarter anticlockwise in the turned frame
        im = im.transpose(Image.ROTATE_90)
    return im


def item(p, a):
    """A piece, or with `row` several laid side by side as one line, as they are in the art in
    size, their feet level, `space` (of the line's height) between them."""
    if 'row' not in p:
        return piece(p, a)
    ims = [piece(q, a) for q in p['row']]
    h = max(im.height for im in ims)
    sp = round(h * p.get('space', 0.15))
    out = Image.new('RGBA', (sum(im.width for im in ims) + sp * (len(ims) - 1), h), (0, 0, 0, 0))
    x = 0
    for im in ims:
        out.alpha_composite(im, (x, h - im.height))
        x += im.width + sp
    return out


def lay(g, art, W, L):
    """The title, laid out along the face. In the frame of the reading eye the face is a long
    banner, L by W. Its `rows` are segments along it, each a stack of pieces across it scaled so
    the stack fills the banner's height (with `justify`, each piece of a stack is as wide as the
    widest); the segments follow each other along it, `gap` (of W) apart, and if together they are
    longer than `fill` of the banner they all shrink to fit. Then the banner is turned a quarter
    clockwise to read down the spine (a piece that is to stand upright on the box says `upright`).
    Returns the title's picture
    at S times (RGB) and where it is (a mask)."""
    a = source(g, art)
    bw, bh = L, W  # the banner, before the turn
    m = g.get('margin', 0.06) * W * S
    Lb, Wb = bw * S - 2 * m, bh * S - 2 * m
    gap = g.get('gap', 0.06) * W * S
    rows = g.get('rows') or [[{}]]
    segs = []
    for row in rows:
        row = row if isinstance(row, dict) else {'pieces': row}
        ims = [item(p, a) for p in row['pieces']]
        sc = [p.get('scale', 1) for p in row['pieces']]
        if row.get('justify'):
            wide = max(im.width * s for im, s in zip(ims, sc))
            sc = [wide / im.width for im in ims]
        else:
            sc = [s for s in sc]
        sg = gap * row.get('gap', 0.5)
        nat_h = sum(im.height * s for im, s in zip(ims, sc))
        k = (Wb * row.get('height', 1) - sg * (len(ims) - 1)) / nat_h
        sizes = [(im.width * s * k, im.height * s * k) for im, s in zip(ims, sc)]
        segs.append({'ims': ims, 'sizes': sizes, 'len': max(w for w, _ in sizes), 'sg': sg,
                     'align': row.get('align', 0.5), 'across': row.get('across', 0.5)})
    total = sum(s['len'] for s in segs) + gap * (len(segs) - 1)
    f = min(1, Lb * g.get('fill', 0.9) / total)
    canvas = Image.new('RGBA', (bw * S, bh * S), (0, 0, 0, 0))
    x = m + (Lb - total * f) * g.get('at', 0.5)
    for s in segs:
        hs = sum(h for _, h in s['sizes']) * f + s['sg'] * f * (len(s['ims']) - 1)
        y = m + (Wb - hs) * s['across']
        for im, (w, h) in zip(s['ims'], s['sizes']):
            w, h = max(1, round(w * f)), max(1, round(h * f))
            px = round(x + (s['len'] * f - w) * s['align'])
            canvas.alpha_composite(im.resize((w, h), Image.LANCZOS), (px, round(y)))
            y += h + s['sg'] * f
        x += s['len'] * f + gap * f
    canvas = canvas.transpose(Image.ROTATE_270)  # clockwise: the banner's top faces the spine's right
    c = np.array(canvas).astype(float)
    alpha = ndi.gaussian_filter(c[:, :, 3], g.get('soften', 1.0))
    mask = clean_mask(alpha > 127, g.get('speck', 120))
    rgb = ndi.median_filter(c[:, :, :3], size=(g.get('smooth', 3),) * 2 + (1,))
    return rgb, mask, f * total / Lb


def run(box, spec, art, out):
    W = spec.get('width', 120)
    L = round(W / spec['aspect'])
    bpal, blab = backdrop(spec, art, W, L)
    g = spec['logo']
    rgb, mask, span = lay(g, art, W, L)
    lpal = palette(rgb[mask], g.get('colours', 10), g.get('seed', 1))
    n = len(lpal)
    llab = nearest(rgb, lpal)
    llab = mode(llab, n, 5, mask)
    llab = despeck(llab, n, g.get('speck', 120), mask)

    back = np.dstack([bpal[blab], np.full(blab.shape, 255)]).astype(np.uint8)
    front = np.dstack([lpal[llab], mask * 255]).astype(np.uint8)
    paths = trace(back, speckle=6, prec=1) + trace(front, speckle=spec.get('vspeck', 6), prec=1)
    body = ''.join('<path fill="%s" d="%s"/>' % p for p in paths)
    # width and height as well as the viewBox: Firefox gives an SVG image with neither a
    # naturalWidth of 0, which the shelf would take for a trace that failed to load.
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d" '
           'preserveAspectRatio="xMidYMid slice">%s</svg>\n') % (W, L, W, L, body)
    open(os.path.join(out, box + '.svg'), 'w').write(svg)
    flat = np.where(mask[:, :, None], lpal[llab], bpal[blab]).astype(np.uint8)
    Image.fromarray(flat).resize((W * 2, L * 2), Image.LANCZOS).save(os.path.join(out, box + '.png'))
    hexof = lambda c: '#%02x%02x%02x' % tuple(c)
    ys = np.nonzero(mask.any(1))[0]
    meta = {'top': hexof(bpal[np.bincount(blab[:S * 4].ravel(), minlength=len(bpal)).argmax()]),
            'main': hexof(bpal[np.bincount(blab.ravel(), minlength=len(bpal)).argmax()]),
            'bytes': len(svg), 'gzip': len(gzip.compress(svg.encode(), 9)),
            'colours': [len(bpal), n], 'paths': len(paths),
            'title': round((ys[-1] - ys[0] + 1) / (L * S), 2) if len(ys) else 0}
    print(box, meta)
    return meta


if __name__ == '__main__':
    art, out = sys.argv[1], sys.argv[2]
    specs = json.load(open(os.path.join(HERE, 'boxes.json')))
    want = sys.argv[3:] or [k for k in specs if not k.startswith('_')]
    os.makedirs(out, exist_ok=True)
    mp = os.path.join(out, 'meta.json')
    meta = json.load(open(mp)) if os.path.exists(mp) else {}
    for p in want:
        meta[p] = run(p, specs[p], art, out)
    json.dump(meta, open(mp, 'w'), indent=1, sort_keys=True)
