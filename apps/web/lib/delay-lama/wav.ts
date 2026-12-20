/** A 16-bit PCM WAV file of the given channels, which are the same length. */
export function encodeWav(channels: readonly Float32Array[], sampleRate: number): ArrayBuffer {
  const numCh = channels.length
  const frames = channels[0]?.length ?? 0
  const bytesPerFrame = numCh * 2
  const dataBytes = frames * bytesPerFrame
  const buf = new ArrayBuffer(44 + dataBytes)
  const v = new DataView(buf)
  const ascii = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i))
  }
  ascii(0, "RIFF")
  v.setUint32(4, 36 + dataBytes, true)
  ascii(8, "WAVE")
  ascii(12, "fmt ")
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, numCh, true)
  v.setUint32(24, sampleRate, true)
  v.setUint32(28, sampleRate * bytesPerFrame, true)
  v.setUint16(32, bytesPerFrame, true)
  v.setUint16(34, 16, true)
  ascii(36, "data")
  v.setUint32(40, dataBytes, true)
  let o = 44
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]))
      v.setInt16(o, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true)
      o += 2
    }
  }
  return buf
}

/** The largest absolute sample: 0 for a silent render. */
export function peak(channels: readonly Float32Array[]): number {
  let p = 0
  for (const ch of channels) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]))
  return p
}
