"""Traces one shelf box's face from a pack's Steam art: crop, turn, flatten, trace, write SVG.

    venv/bin/python -I trace.py <art folder> <out folder> [pack ...]

boxes.json says, for each pack, which picture, where to cut and how. Writes <pack>.svg into the
out folder, <pack>.png beside it for looking at, and the colours the page needs to meta.json.
"""
import io, json, os, re, sys, gzip
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.cluster.vq import kmeans2

HERE = os.path.dirname(os.path.abspath(__file__))
# The console's own tracer (vtracer, spline mode, the same settings), so the two look alike.
sys.path.insert(0, os.path.join(HERE, '..', 'jackbox-console-trace'))
from vt import trace  # noqa: E402
S = 4  # as vt.py: labels are made on a grid this many times finer than the picture


def flatten(rgb, k, seed, smooth):
    """The picture's k flat colours, and which one each pixel at S times is."""
    a = ndi.median_filter(rgb.astype(float), size=(smooth, smooth, 1))
    px = a.reshape(-1, 3)
    np.random.seed(seed)
    pal, _ = kmeans2(px, k, minit='++', seed=seed, iter=30)
    pal = np.clip(np.round(pal), 0, 255).astype(int)
    pal = np.unique(pal, axis=0)
    h, w = rgb.shape[:2]
    big = np.array(Image.fromarray(a.astype(np.uint8)).resize((w * S, h * S), Image.BICUBIC)).astype(int)
    d = ((big[:, :, None, :] - pal[None, None]) ** 2).sum(3)
    lab = d.argmin(2).astype(np.uint8)
    return pal, lab


def mode(lab, n, size):
    out = lab.copy(); best = np.zeros(lab.shape, np.float32)
    for k in range(n):
        c = ndi.uniform_filter((lab == k).astype(np.float32), size)
        u = c > best; best = np.where(u, c, best); out[u] = k
    return out


def despeck(lab, n, minpx):
    """Islands under minpx (at S times) take the colour round them."""
    for _ in range(2):
        for k in range(n):
            m = lab == k
            cc, cnt = ndi.label(m)
            if cnt == 0: continue
            sz = ndi.sum(m, cc, range(1, cnt + 1))
            small = np.isin(cc, np.where(sz < minpx)[0] + 1)
            if small.any():
                keep = ~small
                idx = ndi.distance_transform_edt(~keep, return_distances=False, return_indices=True)
                lab[small] = lab[idx[0][small], idx[1][small]]
    return lab


def face(spec, art):
    """The cut, turned so it reads top to bottom, `width` pixels across; and the face's length."""
    im = Image.open(os.path.join(art, spec['source'])).convert('RGB')
    x, y, w, h = spec['crop']
    im = im.crop((x, y, x + w, y + h))
    if spec.get('turn', True):
        im = im.rotate(-90, expand=True)  # clockwise: the top of the cut faces the spine's right
    width = spec.get('width', 120)
    long = round(width / spec['aspect'])
    im = im.resize((width, max(1, round(im.height * width / im.width))), Image.LANCZOS)
    a = np.array(im)
    if a.shape[0] > long:  # too long for the face: the part of it `at` says (0.5, the middle)
        off = round((a.shape[0] - long) * spec.get('at', 0.5))
        a = a[off:off + long]
    return a, long


def nearest(pal, hexes):
    c = np.array([int(hexes[i:i + 2], 16) for i in (1, 3, 5)])
    return ((pal - c) ** 2).sum(1).argmin()


def pad(lab, long, at, pal, fill):
    """Too short for the face: each end carried on in the one colour most of that end is, or
    in the palette's nearest to `fill` [top, end] where that is given."""
    lack = long * S - lab.shape[0]
    if lack <= 0:
        return lab
    first = round(lack * at)
    top = np.bincount(lab[:S * 3].ravel()).argmax()
    end = np.bincount(lab[-S * 3:].ravel()).argmax()
    if fill:
        top, end = nearest(pal, fill[0]), nearest(pal, fill[1])
    w = lab.shape[1]
    return np.concatenate([np.full((first, w), top, lab.dtype), lab,
                           np.full((lack - first, w), end, lab.dtype)])


def run(pack, spec, art, out):
    rgb, long = face(spec, art)
    pal, lab = flatten(rgb, spec.get('colours', 10), spec.get('seed', 1), spec.get('smooth', 3))
    n = len(pal)
    lab = mode(lab, n, 5)
    lab = despeck(lab, n, spec.get('speck', 120))
    lab = pad(lab, long, spec.get('at', 0.5), pal, spec.get('fill'))
    rgba = np.dstack([pal[lab], np.full(lab.shape, 255)]).astype(np.uint8)
    paths = trace(rgba, speckle=spec.get('vspeck', 6), prec=1)
    h, w = lab.shape[0] // S, lab.shape[1] // S
    body = ''.join('<path fill="%s" d="%s"/>' % p for p in paths)
    # width and height as well as the viewBox: Firefox gives an SVG image with neither a
    # naturalWidth of 0, which the shelf would take for a trace that failed to load.
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d" '
           'preserveAspectRatio="xMidYMid slice">%s</svg>\n') % (w, h, w, h, body)
    path = os.path.join(out, pack + '.svg')
    open(path, 'w').write(svg)
    Image.fromarray(pal[lab].astype(np.uint8)).resize((w * 2, h * 2), Image.LANCZOS).save(
        os.path.join(out, pack + '.png'))
    # The colour at each end of the face (the box's top) and the commonest (its foot).
    ends = lambda rows: '#%02x%02x%02x' % tuple(pal[np.bincount(rows.ravel(), minlength=n).argmax()])
    meta = {'top': ends(lab[:S * 4]), 'end': ends(lab[-S * 4:]), 'main': ends(lab),
            'bytes': len(svg), 'gzip': len(gzip.compress(svg.encode(), 9)), 'colours': n,
            'paths': len(paths)}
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
