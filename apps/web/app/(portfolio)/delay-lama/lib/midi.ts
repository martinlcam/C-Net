import type { MonkEvent } from "./dsp/shell"

/**
 * One MIDI message to a synth event: note on/off, the pitch wheel, and CC 1, 5, 7, 12 and 13
 * (vibrato, glide, level, delay, voice), as MonkSynth's plugin answers them. Anything else is
 * ignored, and a note on with velocity 0 is a note off.
 */
export function midiToEvent(data: ArrayLike<number>): MonkEvent | null {
  if (data.length < 2) return null
  const status = data[0] & 0xf0
  const a = data[1] & 0x7f
  const b = (data[2] ?? 0) & 0x7f
  switch (status) {
    case 0x90:
      return b === 0 ? { type: "noteOff", note: a } : { type: "noteOn", note: a, velocity: b / 127 }
    case 0x80:
      return { type: "noteOff", note: a }
    case 0xe0:
      return { type: "wheel", value: ((b << 7) | a) / 16383 }
    case 0xb0:
      return [1, 5, 7, 12, 13].includes(a) ? { type: "cc", cc: a, value: b } : null
    default:
      return null
  }
}
