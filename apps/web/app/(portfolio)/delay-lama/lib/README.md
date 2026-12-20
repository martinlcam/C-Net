# Delay Lama themes

A theme is a folder here in MonkSynth's theme layout, listed in `index.json`:

| file | size |
| --- | --- |
| `theme.json` | `name` (required), `author`, `version`, `description`, `url` as single-line strings |
| `background.png` | 360x510 main background |
| `monk-strip.png` | animation sprite sheet, 5x6 grid of 314x311 frames (column pitch 314) |
| `knob-left.png`, `knob-right.png` | 50x3000 filmstrips, 60 frames |
| `fader-down-large.png`, `fader-down-sm.png`, `fader-right-sm.png` | fader handles |
| `info.png` | 253x275 info overlay |

Any file that is missing, or 1x1 as in MonkSynth's own placeholders, falls back to the art drawn
in code. Only add art you have the right to publish, and put its credits in `theme.json`.
