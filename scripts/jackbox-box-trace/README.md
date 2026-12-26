# The shelf boxes' traces

`apps/web/public/jackbox/boxes/pp1.svg` to `pp11.svg`, the faces of the Party Pack boxes on the
Jackbox shelf, are made by `trace.py` from each pack's Steam art and nothing else: no path in
them was drawn by hand. It uses the console's own tracer (`../jackbox-console-trace/vt.py`,
vtracer in spline mode), so the boxes and the machine look alike.

    python3 -m venv venv
    venv/bin/pip install vtracer==1.0.0 numpy pillow scipy
    mkdir art      # the pictures, as below
    venv/bin/python -I trace.py art out            # every pack in boxes.json
    venv/bin/python -I trace.py art out pp6 pp7    # or only these
    cp out/pp*.svg ../../apps/web/public/jackbox/boxes/

With the versions above the SVGs come out byte for byte the same.

The pictures are the packs' Steam library capsules, 600 x 900, saved as
`<pack>_library_600x900_2x.jpg`:
`https://cdn.cloudflare.steamstatic.com/steam/apps/<app>/library_600x900_2x.jpg`, with the app
ids in `docs/jackbox.md` (the covers' table). Party Pack 11 is app 3364070; 3827040 is its demo.
Its capsule is not at the plain path; Steam's store API
(`IStoreBrowseService/GetItems`, `include_assets`) names it (`library_capsule_2x`). The
pictures are copyright Jackbox Games, Inc.: keep them out of the repository, and treat them as
downloads (`-I` keeps Python from loading anything from the folder they are in).

## What it does, per pack

1. **Crop** the capsule to the logo or number (`crop`, x, y, width, height). A box shows only a
   strip about a quarter as wide as it is long, 60 px wide on a phone, so a whole cover would
   not read there.
2. **Turn** it a quarter clockwise so it reads down the spine, as the drawn titles do
   (`turn`, default true; pp7 and pp10 stand upright), and scale it to `width` (120) px across.
3. **Flatten**: a median filter (`smooth`, 3) and k-means to `colours` (10) flat colours; each
   pixel is given one of them on a grid four times as fine, then a mode filter, then islands
   under `speck` (120) px of that grid are given to their neighbours.
4. **Fit** the face's shape: `aspect` is the box's art width over length, from `boxLook` in
   `apps/web/app/jackbox/bookcase-layout.ts` (the face, its top taken off, less the 15 % foot).
   A logo shorter than that is padded at both ends in its own top and end colours (`fill`
   overrides them), placed at `at` (0.5) along; a longer one is trimmed there.
5. **Trace** with vtracer (`vspeck`, 6) and write the SVG, with its size and viewBox and
   `preserveAspectRatio="xMidYMid slice"`, so a box a hair off its shape crops rather than
   letterboxes. `<pack>.png` beside it is the flat picture, for looking at; `meta.json` has
   the colours at each end and the commonest, the bytes and the gzipped bytes.

The top colour goes in `TRACED` in `apps/web/app/jackbox/box-face.ts` as the box's `bg`, the
colour the face is until its trace comes; the foot and badge colours there are picked by eye
from the cover (the test checks they contrast).

## The crops

| Pack | Crop | Turned | Colours | Other | Bytes | Gzipped |
| --- | --- | --- | --- | --- | --- | --- |
| pp1 | 30, 60, 520 x 250 | yes | 6 | smooth 7, speck 600 (the wood grain) | 93.9 KB | 31.4 KB |
| pp2 | 10, 40, 590 x 230 | yes | 10 | speck 220 | 79.7 KB | 25.9 KB |
| pp3 | 110, 70, 380 x 230 | yes | 8 | | 55.8 KB | 16.1 KB |
| pp4 | 120, 60, 350 x 250 | yes | 12 | | 36.4 KB | 12.3 KB |
| pp5 | 60, 30, 490 x 280 | yes | 14 | | 44.1 KB | 14.6 KB |
| pp6 | 115, 60, 385 x 330 | yes | 12 | speck 60 | 70.3 KB | 20.5 KB |
| pp7 | 25, 40, 285 x 290 | no | 14 | | 50.8 KB | 14.8 KB |
| pp8 | 40, 420, 530 x 410 | yes | 14 | speck 180 | 84.4 KB | 26.0 KB |
| pp9 | 10, 20, 580 x 250 | yes | 12 | speck 220 | 85.4 KB | 26.6 KB |
| pp10 | 130, 20, 340 x 395 | no | 12 | fill #10292f, #2e314c | 78.8 KB | 23.5 KB |
| pp11 | 60, 155, 470 x 275 | yes | 12 | | 50.9 KB | 15.6 KB |

730 KB together, 227 KB gzipped. `box-face.test.ts` holds each under 110 KB. Fewer
colours, a bigger `speck` or a narrower `width` make one smaller; at 96 px across the set is a
quarter smaller and the lettering visibly worse.
