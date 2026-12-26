# The shelf boxes' traces

`apps/web/public/jackbox/boxes/<id>.svg`, the faces of the boxes on the Jackbox shelf, are made by
`trace.py` from each game's Steam art and nothing else: no path in them was drawn by hand. It uses
the console's own tracer (`../jackbox-console-trace/vt.py`, vtracer in spline mode), so the boxes
and the machine look alike.

Each face is two traces in one SVG: behind, a strip of the game's cover artwork, made calm; on top,
its title logo, cut into its own pieces and laid along the face so that it fills it. A traced box
has no cap, foot or number badge: the logo says which game it is.

    python3 -m venv venv
    venv/bin/pip install vtracer==1.0.0 numpy==2.5.5 pillow==13.0.0 scipy==1.18.1
    mkdir art      # the pictures, as below
    venv/bin/python -I trace.py art out            # every box in boxes.json
    venv/bin/python -I trace.py art out pp6 pp7    # or only these
    cp out/*.svg ../../apps/web/public/jackbox/boxes/

With the versions above the SVGs come out byte for byte the same.

## The pictures

Every game's Steam app id is in `boxes.json` (`app`). Look its pictures up with the store API,
`https://api.steampowered.com/IStoreBrowseService/GetItems/v1?input_json=...` with
`{"ids": [{"appid": <app>}], "context": {"language": "english", "country_code": "US"},
"data_request": {"include_assets": true}}`: its `assets` give each file's name under
`https://shared.steamstatic.com/store_item_assets/` + `asset_url_format`. The title logos are not
listed there but sit at `https://shared.steamstatic.com/store_item_assets/steam/apps/<app>/logo_2x.png`
(or `logo.png`). Save each as `<box>_<asset>`, the names `boxes.json` gives:

- `<box>_logo_2x.png` (1280 x 720), or `<box>_logo.png` (640 x 360) where there is no 2x (pp5,
  pp7, quiplash2): the title logo on a see-through ground, the one Steam lays over the library
  hero.
- `<box>_library_hero.jpg` (1920 x 620), the `library_hero` asset: the cover's artwork without the
  title, for behind; pp11 takes `library_hero_2x` (3840 x 1240), as `pp11_library_hero_2x.jpg`.
- `<box>_library_capsule_2x.jpg`, the `library_capsule_2x` asset (600 x 900): pp3's title and
  pp12's.
- `pp11_header_2x.jpg`, the `header_2x` asset (920 x 430): pp11's title, which sits whole on flat
  black.

Steam has no logo for Party Pack 11 (app 3364070; 3827040 is its demo) or Party Pack 12 (app
4199960). Quiplash 3 (`quiplash3` on the shelf) has no Steam product of its own, only a place in
Party Pack 7, so it has no art of its own and its box stays drawn.

The pictures are copyright Jackbox Games, Inc.: keep them out of the repository, and treat them as
downloads (`-I` keeps Python from loading anything from the folder they are in).

## What it does, per box

The face is `width` (120) px across and `width / aspect` long, where `aspect` is the box's art
width over length from `boxLook` in `apps/web/app/jackbox/bookcase-layout.ts` (the face with its
top taken off). Everything is worked out on a grid four times as fine.

1. **Behind** (`back`): a strip of the hero (`cut`: x, y and width; its height follows from the
   face's shape), turned a quarter clockwise with the box, blurred hard (`blur`, 6), pulled
   towards its own average (`mute`, 0.45), towards black (`dim`, 0.3) and towards white (`lift`,
   0), then flattened to `colours` (4) by k-means, a wide mode filter, and islands under `speck`
   (4000) given to their neighbours: a few large, quiet shapes. With `plain` the strip gives only
   its commonest colour, run from a little lighter at the top to a little darker at the foot
   (`swing`, 0.12).
2. **The title** (`logo`): the logo picture, cut (`crop`) and keyed where it is not see-through
   already (`key` [colour, tolerance] takes out a flat ground, with `holes` the ground inside the
   lettering kept; `keep` [[colour, tolerance], ...] keeps only pixels near those colours). Then
   its pieces, each cut by a `box` [x0, y0, x1, y1] or a `poly` in the logo's own pixels: with
   `whole` (the default) every shape whose middle lies in it comes whole, edge and glow and all;
   `whole: false` takes only the pixels inside, for a cut through a flat ground. A piece may keep
   only some colours (`keep`) or some lightness (`lum` [low, high]); `clear` takes out what
   another piece of a given lightness laid over it, and `mend` (px) closes those notches with the
   piece's own nearest colour. `rotate` (degrees, anticlockwise) straightens a slanted line, and
   `upright` stands the piece upright on the box (a number at the foot). Pieces are only cut,
   straightened, moved and scaled: nothing is drawn.
3. **Laying out** (`rows`): seen as the eye reads it, the face is a long banner. Each row is a
   segment of it, a stack of pieces across the spine (a `row` item sets several side by side as
   one line, `space` apart) scaled to fill the banner's height less a `margin` (0.06 of the
   width); with `justify` each line of the stack is as wide as the widest. The segments follow
   each other along the banner, `gap` (0.06) apart; if together they are longer than `fill`
   (0.9) of it, they all shrink to fit. The banner is turned a quarter clockwise to read down the
   spine. With no `rows` the logo is one piece.
4. **Flatten** the title: a median filter (`smooth`, 3), its edge softened (`soften`, 1) and cut
   where half see-through, k-means to `colours` (10), a mode filter, and islands under `speck`
   (120) given to their neighbours, inside the title only.
5. **Trace** both with vtracer and write one SVG, the artwork first, with its size and viewBox and
   `preserveAspectRatio="xMidYMid slice"`, so a box a hair off its shape crops rather than
   letterboxes. `<box>.png` beside it is the flat picture, for looking at; `meta.json` has the
   commonest colour at the top end (it goes in `TRACED` in `apps/web/app/jackbox/box-face.ts` as
   the box's `bg`), the bytes, the gzipped bytes and `title`, how much of the face's length the
   title spans.

## Per box

| Box | Steam app | Title from | Laid out | Title spans | Bytes | Gzipped |
| --- | --- | --- | --- | --- | --- | --- |
| `pp1` | 331670 | `logo_2x.png` | the stamp's two lines, each straightened, end to end; the stamp's frame left out. Behind lifted towards white for the blue | 88% | 81.4 KB | 26.6 KB |
| `pp2` | 397460 | `logo_2x.png` | two lines straightened and stacked, then the diamond 2 (turned with them) | 87% | 16.0 KB | 6.5 KB |
| `pp3` | 434170 | `library_capsule_2x.jpg` | title from the capsule (115, 80, 370 x 250, black taken out): two lines, then the 3 on its tag, upright. Behind dim 0.6 | 72% | 31.2 KB | 11.4 KB |
| `pp4` | 610180 | `logo_2x.png` | the JACKBOX over PARTY and PACK side by side, justified; the striped 4 upright | 77% | 20.2 KB | 7.9 KB |
| `pp5` | 774461 | `logo.png` | the red banner (straightened, cut off where the 5 lies over its end), then the 5 upright | 66% | 25.8 KB | 9.7 KB |
| `pp6` | 1005300 | `logo_2x.png` | the black lettering (by its lightness) as JACKBOX over PARTY PACK; the 6 upright, the lettering that lay over it taken out and the notches closed with its own nearest colour (`mend`) | 62% | 26.3 KB | 9.9 KB |
| `pp7` | 1211630 | `logo.png` | whole, upright, with a hair of margin: the ribbons lie across the 7 and could not part without redrawing it. Behind blur 14, 3 colours | 23% | 56.8 KB | 16.6 KB |
| `pp8` | 1552350 | `logo_2x.png` | THE / Jackbox / PARTY PACK as they are, then the candle 8 upright. Behind dim 0.45 | 87% | 62.2 KB | 20.8 KB |
| `pp9` | 1850960 | `logo_2x.png` | THE JACKBOX over PARTY and PACK side by side, justified; the cloud 9 upright | 86% | 49.8 KB | 17.9 KB |
| `pp10` | 2216830 | `logo_2x.png` | the two lines stacked, then the 10 upright | 77% | 44.6 KB | 15.7 KB |
| `pp11` | 3364070 | `header_2x.jpg` | title from the store header (90, 100, 362 x 210, black taken out): THE JACKBOX over PARTY and PACK side by side; the 11 upright | 64% | 60.8 KB | 20.6 KB |
| `pp12` | 4199960 | `library_capsule_2x.jpg` | title from the library capsule (165, 65, 270 x 300), only its black and coral kept: two lines, then the 12 upright. Behind plain (the hero's commonest colour, a soft run), lifted | 87% | 35.5 KB | 13.5 KB |
| `party-starter` | 1755580 | `logo_2x.png` | THE JACKBOX over PARTY and STARTER side by side; the neon frame left out | 64% | 18.0 KB | 6.8 KB |
| `naughty` | 2652000 | `logo_2x.png` | the sign's black taken out: JACKBOX over Naughty Pack, then the box upright; the frame's tubes left out | 59% | 81.7 KB | 27.8 KB |
| `survey-scramble` | 2948640 | `logo_2x.png` | THE JACKBOX and SURVEY side by side, over SCRAMBLE | 88% | 20.7 KB | 7.9 KB |
| `quiplash` | 351510 | `logo_2x.png` | only the green and blue lettering (`keep`), with the cracks through it as the logo has them; the bubble left out. Behind lifted, as the bubble is white | 54% | 18.7 KB | 7.0 KB |
| `quiplash2` | 1111940 | `logo.png` | the QUIPLASH banner, the 2 (its orange, yellow and black), the InterLASHional ribbon, end to end; the globe left out | 87% | 59.0 KB | 20.1 KB |
| `drawful2` | 442070 | `logo_2x.png` | whole, kept to the middle (`fill` 0.69) as the box lies on the shelf and shows only about three quarters of its length. Behind lifted, as its cover is white paper | 67% | 18.5 KB | 6.3 KB |

727 KB together, 253 KB gzipped. `box-face.test.ts` holds each under 110 KB. Fewer
colours, a bigger `speck` or a narrower `width` make one smaller.
