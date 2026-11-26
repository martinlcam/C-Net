import { ImageResponse } from "next/og"

export const alt = "Martin Cam — VP of Engineering at Futurity"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

/* the card shown when a page is shared: the hero's sheet, reduced to its name */
export default function OpengraphImage() {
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
      <div style={{ fontSize: 30, letterSpacing: 6, textTransform: "uppercase" }}>martin.cam</div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 148, fontWeight: 700, letterSpacing: -6, lineHeight: 1 }}>
          Martin Cam
        </div>
        <div style={{ marginTop: 28, fontSize: 44, color: "#3a3a3a" }}>
          VP of Engineering at Futurity · Vancouver
        </div>
      </div>
    </div>,
    size
  )
}
