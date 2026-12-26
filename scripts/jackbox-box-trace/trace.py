"""Traces one shelf box's face from a pack's Steam art: the cover's artwork behind, the whole
title logo on top, both turned to read down the spine, flattened and traced to one SVG.

    venv/bin/python -I trace.py <art folder> <out folder> [pack ...]

boxes.json says, for each pack, which pictures, where to cut and how. Writes <pack>.svg into the
out folder, <pack>.png beside it for looking at, and the colours the page needs to meta.json.
"""
import json, os, sys, gzip
import numpy as np
from PIL import Image, ImageFilter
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
    """The cover's artwork behind the title: a strip of it turned with the box, blurred, made
    quieter (`dim` towards black, `mute` towards its own average) and flattened. Labels at S."""
    b = spec['back']
    im = Image.open(os.path.join(art, b['source'])).convert('RGB')
    x, y, w = b['cut']
    h = round(w * W / L)  # the face's shape, before the turn
    im = im.crop((x, y, x + w, y + h))
    if b.get('turn', True):
        im = im.rotate(-90, expand=True)
    im = im.resize((W, L), Image.LANCZOS).filter(ImageFilter.GaussianBlur(b.get('blur', 2)))
    a = np.array(im).astype(float)
    a = a * (1 - b.get('mute', 0.3)) + a.reshape(-1, 3).mean(0) * b.get('mute', 0.3)
    a = a * (1 - b.get('dim', 0.3))
    pal = palette(a.reshape(-1, 3), b.get('colours', 5), 1)
    big = np.array(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((W * S, L * S), Image.BICUBIC))
    lab = nearest(big, pal)
    lab = mode(lab, len(pal), 9)
    lab = despeck(lab, len(pal), b.get('speck', 900))
    return pal, lab


def logo(spec, art, W, L):
    """The whole title logo, turned and as large as fits in the face less its margin, placed `at`
    along it. Returns its picture at S times (RGB) and where it is (a mask)."""
    g = spec['logo']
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
    im = Image.fromarray(a.astype(np.uint8), 'RGBA')
    im = im.crop(Image.fromarray(((a[:, :, 3] > 127) * 255).astype(np.uint8)).getbbox())
    if g.get('turn', True):
        im = im.rotate(-90, expand=True)  # clockwise: the top of the logo faces the spine's right
    m = g.get('margin', 0.08) * W * S
    scale = min((W * S - 2 * m) / im.width, (L * S - 2 * m) / im.height) * g.get('scale', 1)
    lw, lh = round(im.width * scale), round(im.height * scale)
    im = im.resize((lw, lh), Image.LANCZOS)
    canvas = Image.new('RGBA', (W * S, L * S), (0, 0, 0, 0))
    top = round(m + (L * S - 2 * m - lh) * g.get('at', 0.5))
    canvas.paste(im, ((W * S - lw) // 2, top))
    c = np.array(canvas).astype(float)
    alpha = ndi.gaussian_filter(c[:, :, 3], g.get('soften', 1.0))
    mask = clean_mask(alpha > 127, g.get('speck', 120))
    rgb = ndi.median_filter(c[:, :, :3], size=(g.get('smooth', 3),) * 2 + (1,))
    return rgb, mask


def run(pack, spec, art, out):
    W = spec.get('width', 120)
    L = round(W / spec['aspect'])
    bpal, blab = backdrop(spec, art, W, L)
    rgb, mask = logo(spec, art, W, L)
    g = spec['logo']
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
    open(os.path.join(out, pack + '.svg'), 'w').write(svg)
    flat = np.where(mask[:, :, None], lpal[llab], bpal[blab]).astype(np.uint8)
    Image.fromarray(flat).resize((W * 2, L * 2), Image.LANCZOS).save(os.path.join(out, pack + '.png'))
    hexof = lambda c: '#%02x%02x%02x' % tuple(c)
    meta = {'top': hexof(bpal[np.bincount(blab[:S * 4].ravel(), minlength=len(bpal)).argmax()]),
            'main': hexof(bpal[np.bincount(blab.ravel(), minlength=len(bpal)).argmax()]),
            'bytes': len(svg), 'gzip': len(gzip.compress(svg.encode(), 9)),
            'colours': [len(bpal), n], 'paths': len(paths)}
    print(pack, meta)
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
