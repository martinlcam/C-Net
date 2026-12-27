# The shelf boxes' traces

`apps/web/public/jackbox/boxes/<id>.svg`, the faces of the boxes on the Jackbox shelf, are made by
`trace.py` from each game's own art (Steam's, and for three boxes Jackbox's own site) and nothing
else: no path in them was drawn by hand. It uses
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
4199960).

Three boxes take files from Jackbox's own site, listed under `sources` in `boxes.json` with their
addresses; save each under the name given there:

- `pp7_wordmark.png` (1600 x 1773), `https://cms-assets.jackboxgames.com/pp7_wordmark_5463166fd8.png`,
  from https://www.jackboxgames.com/games/the-jackbox-party-pack-7: Party Pack 7's logo at five
  times Steam's `logo.png`, its ribbons sharp enough to cut out and read on their own.
- `quiplash2_wordmark.png` (1543 x 1264),
  `https://cms-assets.jackboxgames.com/quip2inter_wordmark_54ca91e2e8.png`, from
  https://www.jackboxgames.com/games/quiplash-2-interlashional: the same logo at 3.7 times Steam's,
  where the 2 is large enough to stand on its own.
- Quiplash 3 (`quiplash3` on the shelf) has no Steam product of its own, only a place in Party
  Pack 7 and The Jackbox Party Starter, so it has no `app` but its `page`,
  https://www.jackboxgames.com/games/quiplash-3, which shows `quiplash3_wordmark.png` (1600 x 1441),
  `https://cms-assets.jackboxgames.com/quip3_wordmark_08d440beb8.png`, and the splash behind it,
  `quiplash3_splash.jpg` (4000 x 2250), `https://cms-assets.jackboxgames.com/quip3_splash_8ff2533558.jpg`.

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
   piece's own nearest colour. `fill` keeps, as the art has it, what the kept colours enclose (a
   ribbon's lettering); `rim` (px) adds the dark art within that distance of what was kept, the
   piece's own outline (only inside its `box` or `poly`). `rotate` (degrees, anticlockwise) straightens a slanted line, and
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
| `pp7` | 1211630 | `pp7_wordmark.png` | the two ribbons, only their cream kept (`keep`) with the lettering on it (`fill`), straightened and stacked: THE JACKBOX over PARTY PACK; then the whole logo, the 7 with its ribbons, upright. Behind 6 colours, less muted, so the hero's figures show | 87% | 89.1 KB | 28.5 KB |
| `pp8` | 1552350 | `logo_2x.png` | THE / Jackbox / PARTY PACK as they are, then the candle 8 upright. Behind dim 0.45 | 87% | 62.2 KB | 20.8 KB |
| `pp9` | 1850960 | `logo_2x.png` | THE JACKBOX over PARTY and PACK side by side, justified; the cloud 9 upright | 86% | 49.8 KB | 17.9 KB |
| `pp10` | 2216830 | `logo_2x.png` | the two lines stacked, then the 10 upright | 77% | 44.6 KB | 15.7 KB |
| `pp11` | 3364070 | `header_2x.jpg` | title from the store header (90, 100, 362 x 210, black taken out): THE JACKBOX over PARTY and PACK side by side; the 11 upright | 64% | 60.8 KB | 20.6 KB |
| `pp12` | 4199960 | `library_capsule_2x.jpg` | title from the library capsule (165, 65, 270 x 300), only its black and coral kept: two lines, then the 12 upright. Behind plain (the hero's commonest colour, a soft run), lifted | 87% | 35.5 KB | 13.5 KB |
| `party-starter` | 1755580 | `logo_2x.png` | THE JACKBOX over PARTY and STARTER side by side; the neon frame left out | 64% | 18.0 KB | 6.8 KB |
| `naughty` | 2652000 | `logo_2x.png` | the sign's black taken out: JACKBOX over Naughty Pack, then the box upright; the frame's tubes left out | 59% | 81.7 KB | 27.8 KB |
| `survey-scramble` | 2948640 | `logo_2x.png` | THE JACKBOX and SURVEY side by side, over SCRAMBLE | 88% | 20.7 KB | 7.9 KB |
| `quiplash` | 351510 | `logo_2x.png` | only the green and blue lettering (`keep`), with the cracks through it as the logo has them; the bubble left out. Behind lifted, as the bubble is white | 54% | 18.7 KB | 7.0 KB |
| `quiplash2` | 1111940 | `quiplash2_wordmark.png` | the QUIPLASH banner beside the InterLASHional ribbon (its yellow and gold with what they enclose, and its own outline: `rim`), justified; then the 2, its orange with its own outline and cracks (`rim`), upright, the width of the face; the globe left out. 14 colours | 58% | 60.4 KB | 20.0 KB |
| `quiplash3` | none: its `page` | `quiplash3_wordmark.png` | the QUIPLASH slab with its flaps, then the clay 3 (its blues only), end to end and not upright, as the box lies; kept to the part a lying box shows (`fill` 0.62). Behind a strip of `quiplash3_splash.jpg` (0, 700, 4000) | 49% | 72.5 KB | 23.9 KB |
| `drawful2` | 442070 | `logo_2x.png` | whole, kept to the middle (`fill` 0.69) as the box lies on the shelf and shows only about three quarters of its length. Behind lifted, as its cover is white paper | 67% | 18.5 KB | 6.3 KB |

833 KB together, 289 KB gzipped. `box-face.test.ts` holds each under 110 KB. Fewer
colours, a bigger `speck` or a narrower `width` make one smaller.
