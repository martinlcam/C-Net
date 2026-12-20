/** The computer keyboard as a piano: a row of white keys on A-K with the black keys above them. */
const KEY_OFFSETS: Readonly<Record<string, number>> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
}

export const BASE_NOTE = 48 // C3, the bottom of the XY pad's range

/** The note a key plays at an octave shift, or undefined for a key that plays nothing. */
export function keyToNote(code: string, octave = 0): number | undefined {
  const offset = KEY_OFFSETS[code]
  return offset === undefined ? undefined : BASE_NOTE + offset + octave * 12
}

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
export const noteName = (note: number) => `${NAMES[note % 12]}${Math.floor(note / 12) - 1}`
export const isBlack = (note: number) => [1, 3, 6, 8, 10].includes(note % 12)
