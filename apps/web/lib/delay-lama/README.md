# Delay Lama: a web port of MonkSynth

`monksynth/` and `processor.ts`, `params.ts` are a TypeScript port of
[MonkSynth](https://github.com/JonET/monksynth) by Jonathan Taylor (MIT, see
`monksynth/LICENSE`): its C engine (`c/monksynth.c`, `voice.c`, `delay.c`) and its VST3
processor and controller logic. The classic theme in `public/delay-lama/themes/classic/` is
AudioNerdz's Delay Lama (2002) artwork, as MonkSynth bundles it. MonkSynth's "Smiley Face" theme
and its `dll_extractor` are not included.

`monksynth/__fixtures__/` holds `reference-harness.c`, which renders scripted scenarios with the
native C engine, and `c-reference.json`, its output; `monksynth.test.ts` renders the same scripts
with the port and checks it agrees to float precision.

## Where it differs from MonkSynth

The engine:

- Floats are emulated with `Math.fround` at each step the C rounds to `float`. Library functions
  (`sinf`, `expf`, `powf`) are computed in double and rounded, so a value can differ from a
  given libm in its last bit; against the reference renders the difference is about 1e-7.
- The tables that depend only on the sample rate are shared between engines rather than built
  per instance. The values are the same.

The plugin layer (`processor.ts`, `worklet.ts`):

- It runs in an AudioWorklet of 128-frame blocks. Events carry absolute frames and are applied at
  their frame inside a block, parameters before notes at equal frames, then in arrival order, as
  `Processor::process` does with a host's sample offsets.
- `allNotesOff` is new: the piano roll's Stop uses it, where a host would send note-offs
  itself.
- The vowel the face and fader follow while the pad drives it is posted to the page at most every
  1/60 s, not every block.
- The page loads the bundled worklet at its content hash (`?v=`, from `next.config.js`) and says
  hello with `PROTOCOL_VERSION` on start; a worklet that does not answer with the same version
  is an older cached copy, and the page asks for a reload.
- MIDI CC7 goes to Level, as the controller maps it; Web MIDI messages are turned into the
  events a host would send (`midiToEvent`).

The editor (`panel.ts`, `monk-anim.ts`, `app/(portfolio)/delay-lama/`):

- The 360x510 panel is drawn from `editor.uidesc`'s positions with CSS and scaled by whole
  numbers, with pixelated rendering. Below 360px wide it shrinks by a fraction.
- The monk is drawn at (22, 5), not the uidesc's (22, 4): the frames were cut from the
  background at (22, 5), where their edges meet it seamlessly; at 4 they sit a pixel high. The
  opaque frame covers the yellow "not enough memory" box either way.
- The monk animation (`monk_view.cpp`) is ported tick for tick on a 100 ms timer. While the piano
  roll plays, the face follows each note's vowel.
- Knobs are dragged vertically and horizontally in a straight line over 200 px (the uidesc's
  knob-range), Shift for the 1.5 zoom; VST3Editor's default circular mode is not reproduced.
  Faders drag relative to where they are pressed, Shift for the 10x zoom. The wheel steps 0.01.
- The pitch bend fader springs back to centre over 180 ms with a cubic ease-out, run by a 16 ms
  JavaScript interval as the controller's timer is.
- The info button opens an overlay laid out as MonkSynth's `InfoView`; its "themes folder"
  section is replaced by credits for the web port and Delay Lama.
- Not in MonkSynth: the computer keyboard and on-screen keys, the settings MonkSynth only exposes
  to a host (vibrato, envelope, unison and the rest) as range inputs, presets in a menu, and the
  piano roll with its WAV export.
- Also not in MonkSynth (`reverb.ts`, `backing.ts`, `chain.ts`): a reverb after the monk, a
  Freeverb-style comb and allpass network with early reflections, off unless the Reverb slider or
  a song turns it up; and the roll's kick and bass, whose bass can pump on the kick's steps. The
  worklet runs the monk, his reverb and then the backing, so the backing stays dry, and the same
  chain renders the export.
