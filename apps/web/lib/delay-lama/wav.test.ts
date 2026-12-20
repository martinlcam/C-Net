import { expect, test } from "bun:test"
import { encodeWav, peak } from "./wav"

test("encodeWav writes a 16-bit PCM RIFF, interleaved and clipped", () => {
  const l = Float32Array.from([0, 1, -1, 2])
  const r = Float32Array.from([0.5, -0.5, 0, -2])
  const buf = encodeWav([l, r], 44100)
  const v = new DataView(buf)
  const text = (at: number, n: number) => String.fromCharCode(...new Uint8Array(buf, at, n))
  expect(buf.byteLength).toBe(44 + 4 * 2 * 2)
  expect(text(0, 4)).toBe("RIFF")
  expect(v.getUint32(4, true)).toBe(36 + 16)
  expect(text(8, 8)).toBe("WAVEfmt ")
  expect(v.getUint16(20, true)).toBe(1)
  expect(v.getUint16(22, true)).toBe(2)
  expect(v.getUint32(24, true)).toBe(44100)
  expect(v.getUint32(28, true)).toBe(44100 * 4)
  expect(v.getUint16(34, true)).toBe(16)
  expect(text(36, 4)).toBe("data")
  const samples = Array.from({ length: 8 }, (_, i) => v.getInt16(44 + 2 * i, true))
  expect(samples).toEqual([0, 16384, 32767, -16384, -32768, 0, 32767, -32768])
})

test("peak is the largest absolute sample", () => {
  expect(peak([new Float32Array(4)])).toBe(0)
  expect(peak([Float32Array.from([0.1, -0.5]), Float32Array.from([0.25])])).toBe(0.5)
})
