# The shelf boxes' traces

`apps/web/public/jackbox/boxes/pp1.svg` to `pp11.svg`, the faces of the Party Pack boxes on the
Jackbox shelf, are made by `trace.py` from each pack's Steam art and nothing else: no path in
them was drawn by hand. It uses the console's own tracer (`../jackbox-console-trace/vt.py`,
vtracer in spline mode), so the boxes and the machine look alike.

Each face is two traces in one SVG: behind, a strip of the pack's cover artwork, made quiet;
on top, the pack's whole title logo, number and all, turned to read down the spine and as large
as the face's width allows. A traced box has no foot and no number badge: the logo says which
pack it is.

    python3 -m venv venv
    venv/bin/pip install vtracer==1.0.0 numpy==2.5.5 pillow==13.0.0 scipy==1.18.1
    mkdir art      # the pictures, as below
    venv/bin/python -I trace.py art out            # every pack in boxes.json
    venv/bin/python -I trace.py art out pp6 pp7    # or only these
    cp out/pp*.svg ../../apps/web/public/jackbox/boxes/

With the versions above the SVGs come out byte for byte the same.

## The pictures

Saved in the art folder under the names `boxes.json` gives (`<pack>_<file>`), from
`https://cdn.cloudflare.steamstatic.com/steam/apps/<app>/<file>`, with the app ids in
`docs/jackbox.md` (the covers' table):

- `logo_2x.png` (1280 x 720), or `logo.png` (640 x 360) where there is no 2x (pp5, pp7): the
  pack's title logo on a see-through ground, the one Steam lays over the library hero.
- `library_hero.jpg` (1920 x 620): the cover's artwork without the title, for behind.
- `library_600x900_2x.jpg`, the library capsule: for pp3 only (below).

Party Pack 11 is app 3364070 (3827040 is its demo). Steam has no logo for it, and its pictures
are not at the plain paths: the store API (`IStoreBrowseService/GetItems`, `include_assets`)
names them, under `https://shared.steamstatic.com/store_item_assets/steam/apps/3364070/`.
pp11 takes `library_hero_2x` (3840 x 1240, saved as `pp11_library_hero.jpg`) and `header_2x`
(920 x 430, saved as `pp11_header_2x.jpg`), whose title sits whole on flat black, clear of the
characters.

The pictures are copyright Jackbox Games, Inc.: keep them out of the repository, and treat them
as downloads (`-I` keeps Python from loading anything from the folder they are in).

## What it does, per pack

The face is `width` (120) px across and `width / aspect` long, where `aspect` is the box's art
width over length from `boxLook` in `apps/web/app/jackbox/bookcase-layout.ts` (the face with its
top taken off; the whole of it, since there is no foot). Everything is worked out on a grid
four times as fine.

1. **Behind** (`back`): a strip of the hero (`cut`: x, y and width; its height follows from the
   face's shape), turned a quarter clockwise with the box, blurred (`blur`, 2), pulled towards
   its own average (`mute`, 0.3) and towards black (`dim`, 0.3) so the title stays in front,
   then flattened to `colours` (5) by k-means, a mode filter, and islands under `speck` (900)
   given to their neighbours.
2. **The title** (`logo`): the logo cut to its own outline (the see-through ground, or `crop`
   then `key`: a title on a flat ground in a cover has that ground taken out, within a
   tolerance, and with `holes` the ground inside the lettering kept, as the cover has it).
   Turned a quarter clockwise (`turn`, default true; pp7 and pp10, whose logos are stacked,
   stand upright), scaled to fit the face less a `margin` (0.08 of its width) all round, and
   placed `at` (0.5) along it. Its edge is softened (`soften`, 1) and cut where it is half
   see-through; specks and pinholes under `speck` (120) go.
3. **Flatten** the title: a median filter (`smooth`, 3) and k-means to `colours` (10), a mode
   filter, and islands under `speck` given to their neighbours, inside the title only.
4. **Trace** both with vtracer and write one SVG, the artwork first, with its size and viewBox
   and `preserveAspectRatio="xMidYMid slice"`, so a box a hair off its shape crops rather than
   letterboxes. `<pack>.png` beside it is the flat picture, for looking at; `meta.json` has the
   commonest colour at the top end (it goes in `TRACED` in `apps/web/app/jackbox/box-face.ts`
   as the box's `bg`: its top, and the face until the trace comes), the bytes and the gzipped
   bytes.

## Per pack

| Pack | Title from | Behind | Other | Bytes | Gzipped |
| --- | --- | --- | --- | --- | --- |
| pp1 | `logo_2x.png` | hero | dim 0.1 (the pale boards), soften 2 (the stamp's grain) | 46.3 KB | 16.3 KB |
| pp2 | `logo_2x.png` | hero | | 22.4 KB | 8.2 KB |
| pp3 | the capsule's title, 115, 80, 370 x 250, black taken out | hero, dim 0.6 | its logo.png sets PARTY PACK in black, lost on the black cover; the capsule has it white | 43.1 KB | 14.8 KB |
| pp4 | `logo_2x.png` | hero | | 27.2 KB | 10.5 KB |
| pp5 | `logo.png` | hero | | 35.2 KB | 12.5 KB |
| pp6 | `logo_2x.png` | hero | margin 0.05 | 26.2 KB | 9.4 KB |
| pp7 | `logo.png` | hero, blur 4, mute 0.5 (the clouds) | upright; 14 colours, smooth 1, speck 30 (the ribbons' lettering) | 60.9 KB | 19.8 KB |
| pp8 | `logo_2x.png` | hero, dim 0.45 (for the yellow lettering) | | 50.1 KB | 17.5 KB |
| pp9 | `logo_2x.png` | hero | | 52.4 KB | 18.3 KB |
| pp10 | `logo_2x.png` | hero | upright | 58.8 KB | 21.3 KB |
| pp11 | `header_2x`'s title, 90, 100, 362 x 210, black taken out | `library_hero_2x` | | 48.9 KB | 16.6 KB |

471 KB together, 165 KB gzipped. `box-face.test.ts` holds each under 110 KB. Fewer colours, a
bigger `speck` or a narrower `width` make one smaller.
