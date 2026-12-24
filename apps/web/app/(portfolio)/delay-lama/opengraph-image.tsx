import { ImageResponse } from "next/og"

export const alt = "Delay Lama: a singing monk in the browser"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

/* A sung vowel's formant peaks, drawn as bars: the synth's sound, not the monk's picture. */
const BARS = Array.from({ length: 48 }, (_, i) => {
  const x = i / 47
  const peak = (at: number, width: number) => Math.exp(-(((x - at) / width) ** 2))
  return Math.round(
    16 + 150 * Math.max(peak(0.16, 0.07), 0.8 * peak(0.42, 0.06), 0.55 * peak(0.7, 0.08))
  )
})

/* the card shown when /delay-lama is shared: the site's card, with the page's name and a voice */
export default function DelayLamaOpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#ffffff",
        color: "#161616",
        padding: 72,
        borderTop: "24px solid #02ff71",
        borderBottom: "24px solid #e79fff",
      }}
    >
      <div style={{ fontSize: 30, letterSpacing: 6, textTransform: "uppercase" }}>
        martin.cam/delay-lama
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 170 }}>
        {BARS.map((h, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing, never reordered
            key={i}
            style={{
              width: 16,
              height: h,
              borderRadius: 4,
              background: i % 2 ? "#e79fff" : "#c96aec",
            }}
          />
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 112, fontWeight: 700, letterSpacing: -5, lineHeight: 1 }}>
          Delay Lama
        </div>
        <div style={{ marginTop: 22, fontSize: 40, color: "#3a3a3a" }}>
          A singing monk synth in the browser
        </div>
      </div>
    </div>,
    size
  )
}
