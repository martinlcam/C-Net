"""Draws the shelf's wood: small SVG tiles of flat-colour grain, for bookcase.module.css.

    python3 scripts/jackbox-shelf-wood/wood.py

writes apps/web/app/jackbox/wood/*.svg. See the README next to this file.
"""

import random
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "apps/web/app/jackbox/wood"


def stripes(r: random.Random, w: int, h: int, lines: int, dark: str, light: str) -> str:
    """Growth rings seen edge-on: thin, uneven bands across a board, repeating every h."""
    bands = []
    y = 0.0
    while True:
        y += r.uniform(h / lines * 0.35, h / lines * 1.65)
        if y >= h:
            break
        thick = r.uniform(0.5, 3.4)
        if r.random() < 0.78:
            bands.append((y, thick, dark, r.uniform(0.3, 0.85)))
        else:
            bands.append((y, thick, light, r.uniform(0.25, 0.6)))
    # Drawn three times over, and three tiles wide, so the warp never pulls in empty space.
    return "".join(
        f'<rect x="{-w}" y="{yy + k * h:.1f}" width="{3 * w}" height="{t:.1f}" '
        f'fill="{c}" fill-opacity="{o:.2f}"/>'
        for k in (-1, 0, 1)
        for yy, t, c, o in bands
    )


def board(
    name: str,
    w: int,
    h: int,
    seed: int,
    base: str,
    dark: str,
    light: str,
    freq: str = "0.002 0.012",
    warp: int = 60,
    lines: int = 40,
    upright: bool = False,
    planks: int = 0,
) -> None:
    """One tile of grain, running along x; `upright` turns it to run along y."""
    r = random.Random(seed)
    body = (
        f'<filter id="g" x="0" y="0" width="{w}" height="{h}" filterUnits="userSpaceOnUse" '
        f'color-interpolation-filters="sRGB">'
        f'<feTurbulence type="fractalNoise" baseFrequency="{freq}" numOctaves="3" '
        f'seed="{seed}" stitchTiles="stitch"/>'
        f'<feDisplacementMap in="SourceGraphic" scale="{warp}" xChannelSelector="R" '
        f'yChannelSelector="G"/></filter>'
        f'<rect x="{-w}" width="{3 * w}" height="{h}" fill="{base}"/>'
        f'<g filter="url(#g)">{stripes(r, w, h, lines, dark, light)}</g>'
    )
    if planks:
        # Boards of a back panel: each a shade off its neighbours, a dark joint between them.
        size = h / planks
        for i in range(planks):
            shade = r.choice(["#000", "#fff"])
            body += (
                f'<rect x="{-w}" y="{i * size:.1f}" width="{3 * w}" height="{size:.1f}" '
                f'fill="{shade}" fill-opacity="{r.uniform(0.02, 0.07):.2f}"/>'
                f'<rect x="{-w}" y="{i * size:.1f}" width="{3 * w}" height="1.6" '
                f'fill="#140a04" fill-opacity="0.55"/>'
                f'<rect x="{-w}" y="{i * size + 1.6:.1f}" width="{3 * w}" height="1" '
                f'fill="#fff" fill-opacity="0.06"/>'
            )
    tw, th = (h, w) if upright else (w, h)
    if upright:
        body = f'<g transform="translate({h} 0) rotate(90)">{body}</g>'
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{tw}" height="{th}" '
        f'viewBox="0 0 {tw} {th}">{body}</svg>\n'
    )
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.svg").write_text(svg)
    print(f"{name}.svg  {tw}x{th}  {len(svg)} bytes")


# Walnut, oiled and gone warm with age: the carcass, its grain along each board.
CARCASS = dict(base="#7b4724", dark="#4a260f", light="#a0683a")
board("carcass", 720, 240, 5, **CARCASS)
board("carcass-upright", 720, 240, 11, **CARCASS, upright=True)
# The top of each shelf board, worn a little paler where things are slid on and off it.
board("board-top", 720, 120, 23, base="#8d5730", dark="#5b3217", light="#b07945", lines=22)
# The back: darker stained boards standing on end, so the boxes stand out against it.
board(
    "back",
    720,
    240,
    17,
    base="#3e2314",
    dark="#241207",
    light="#56331d",
    freq="0.003 0.02",
    warp=40,
    lines=34,
    upright=True,
    planks=3,
)
