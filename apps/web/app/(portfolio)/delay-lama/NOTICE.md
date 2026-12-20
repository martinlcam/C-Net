# Notice

The synthesis code in `lib/dsp/` is a TypeScript port of the DSP layer of
[MonkSynth](https://github.com/JonET/monksynth) by Jonathan Taylor (MIT licence, see `LICENSE`
next to this file). The parameter ranges and defaults, the MIDI mapping, the XY pad, the monk
animation timing and the panel layout follow MonkSynth's plugin code and `editor.uidesc`.

MonkSynth is in turn inspired by Delay Lama, a freeware VST plugin by AudioNerdz (2002). Nothing
from Delay Lama itself (no code, no image, no DLL) is in this repository. The default theme art is
drawn in code; a theme folder in MonkSynth's layout can be dropped into
`public/delay-lama/themes/` to replace it.

Formant-wave-function (FOF) synthesis is the technique of Xavier Rodet (IRCAM).
