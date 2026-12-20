# Delay Lama themes

A theme is a folder here in MonkSynth's theme layout:

| file | size |
| --- | --- |
| `theme.json` | `name` (required), `author`, `version`, `description`, `url` as single-line strings |
| `background.png` | 360x510 main background |
| `monk-strip.png` | animation sprite sheet, 5x6 grid of 314x311 frames (column pitch 314) |
| `knob-left.png`, `knob-right.png` | 50x3000 filmstrips, 60 frames |
| `fader-down-large.png`, `fader-down-sm.png`, `fader-right-sm.png` | fader handles |
| `info.png` | 253x275 info overlay |

The page offers every folder listed in `index.json` that really exists, and starts on `classic`
when that folder is there, otherwise on `default`. A file that is missing, or 1x1 as in
MonkSynth's own placeholders, falls back to the art drawn in code. Put the credits of any art in
its `theme.json`, and only add art you have the right to publish.
