# The shelf's wood

`wood.py` draws the grain of the Jackbox bookcase (`apps/web/app/jackbox/bookcase.module.css`)
as four small SVG tiles in `apps/web/app/jackbox/wood/`:

| Tile | What it is |
|---|---|
| `carcass.svg` | The walnut of the cornice, the base and the shelf boards' front edges, grain along the board |
| `carcass-upright.svg` | The same wood for the sides and the middle upright, grain running up |
| `board-top.svg` | The top of a shelf board, a little paler, seen from above |
| `back.svg` | The dark back boards of a cubby, standing on end, with joints between them |

Each tile is a set of thin bands (the growth rings, seen edge-on), warped by SVG
`feTurbulence` + `feDisplacementMap` so they run and swirl like real grain, in three flat
colours: the look of the traced console, not a photo. The noise is stitched and the bands
repeat with the tile, so it tiles without a seam.

There is no outside texture or image: the tiles are drawn from nothing but the seeds and
colours in the script, so there is nothing to credit on `/attributions`.

To change the wood, change the colours, seeds or sizes at the bottom of `wood.py` and run

    python3 scripts/jackbox-shelf-wood/wood.py

from the repository root (Python 3, nothing to install). It prints each tile's size. Then look
at the shelf at 1280 and 390 px wide. The CSS draws the tiles at `--grain` of their own size
(0.62 on a phone, 0.9 from 640 px), and the mouldings, edges and shade are gradients over them.
