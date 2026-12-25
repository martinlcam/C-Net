# The Jackbox console's trace

`apps/web/public/jackbox/console.svg` is made from `console-source.png` (740 x 740) by these
scripts and by nothing else: no path in it was drawn by hand. Run them again only when the
source picture changes; the numbers in `apps/web/app/jackbox/console-draw.ts` come from the
`meta.json` the last step writes and have to be carried over by hand.

    python3 -m venv venv
    venv/bin/pip install vtracer==1.0.0 numpy pillow scipy
    venv/bin/python quant.py          # the picture's flat colours        -> pal.npy
    venv/bin/python label.py 0.75     # each pixel's colour, at 4x        -> lab.npy, pal2.npy
    venv/bin/python clean.py          # specks and stray edge pixels      -> lab2.npy
    venv/bin/python build.py          # the layers, each traced (vtracer) -> layers.json
    venv/bin/python emit.py ../../apps/web/public/jackbox/console.svg   # and meta.json
    venv/bin/python vt.py 0.75 1      # the whole picture in one piece    -> full.svg
    venv/bin/python cmp.py some.png   # a 740 x 740 render against the source: the numbers

Run from this folder. With the versions above the sheet comes out byte for byte the same.
`rsvg-convert -w 740 -h 740` renders an SVG for `cmp.py`.

What each step is for:

- **quant, label, clean.** The picture is flat colours with dark outlines, saved with soft
  edges. Each pixel is given one of the picture's own 30-odd colours on a grid four times as
  fine, so an edge falls where the soft edge puts it and not on a pixel's side. `0.75` is how
  readily a soft pixel is called outline: it is what keeps the outlines as wide as they are.
- **build.** Cuts the layers out of that map and traces each with vtracer (`vt.py`; spline
  mode, coordinates divided by four, one decimal):
  - `cart`: the cartridge, traced where it stands in the picture. What the slot hides of it
    is not in the picture, so its sides are carried straight down 31 units under the slot's
    line, and the label's hidden end is its top end turned round.
  - `base`: the whole machine with the cartridge taken out. Where it stood there is now the
    slot: two bands of wall in the colours of the slot's walls the picture does show, and
    black at the bottom. The two round keys are taken off the deck, which is filled with the
    deck's green under them.
  - `eject-seat`, `eject-top`, `play-seat`, `play-top`: the two keys, each in the part that
    stays and the part that goes down.
  - `slot-a`, `slot-b`, `window`: the two bars of the slot light and the deck's window, as
    shapes with no colour of their own.
  There is no layer for what is in front of the cartridge. The page draws `base` twice, the
  second time clipped to everything below the slot's near wall (`FRONT_CLIP`), so the two can
  never differ by a hair along the cut.
- **emit.** Writes the sheet, with each colour snapped to the palette and the cartridge's
  four plastics written as `var(--jbx-face|top|side|ring, <the picture's colour>)`.

Measured against the source at 740 x 740 (mean absolute difference per channel of 255; share
of pixels where any channel is more than 32, 64 and 128 off):

| | Size | MAE | > 32 | > 64 | > 128 |
| --- | --- | --- | --- | --- | --- |
| The picture traced in one piece (`full.svg`) | 96 KB | 1.67 | 1.34 % | 0.31 % | 0.02 % |
| The sheet's layers put together as the page does | 136 KB (41.5 KB gzip) | 1.84 | 1.54 % | 0.49 % | 0.06 % |

What differs is the soft edge of every line, which a path renders a little differently, and
two specks: one where the cartridge's lower right corner meets the block, one at the d-pad's
left arm.
