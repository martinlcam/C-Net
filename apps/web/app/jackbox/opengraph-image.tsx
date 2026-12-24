import { ImageResponse } from "next/og"
import { JACKBOX_CARD_IMAGE } from "@/lib/jackbox-card"

export const alt = JACKBOX_CARD_IMAGE.alt
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

type Box = { bg: string; accent: string; strip: "light" | "dark"; w: number; h: number }

/* Spine colours from the shelf's palettes (bookcase-layout.ts); no titles, no publisher marks. */
const CUBBIES: Box[][] = [
  [
    { bg: "#ff7a12", accent: "#c4f53b", strip: "dark", w: 44, h: 196 },
    { bg: "#1f7cf0", accent: "#ff3b2f", strip: "light", w: 38, h: 210 },
    { bg: "#ff3fa4", accent: "#ffe14d", strip: "dark", w: 48, h: 188 },
    { bg: "#a6f0da", accent: "#2b2a8f", strip: "light", w: 36, h: 202 },
    { bg: "#ffd60a", accent: "#e01f7a", strip: "dark", w: 42, h: 192 },
  ],
  [
    { bg: "#6b2fd6", accent: "#ff9be0", strip: "light", w: 46, h: 206 },
    { bg: "#12a150", accent: "#ffe14d", strip: "dark", w: 40, h: 186 },
    { bg: "#e8261c", accent: "#ffd60a", strip: "light", w: 44, h: 212 },
    { bg: "#11c5e6", accent: "#ff4f6d", strip: "dark", w: 38, h: 196 },
  ],
  [
    { bg: "#1c2a7a", accent: "#ff5fa8", strip: "light", w: 42, h: 200 },
    { bg: "#b6f23a", accent: "#7a2fff", strip: "dark", w: 46, h: 190 },
    { bg: "#ff5f57", accent: "#ffffff", strip: "light", w: 38, h: 208 },
    { bg: "#00a3a3", accent: "#ff3fa4", strip: "dark", w: 44, h: 194 },
  ],
  [
    { bg: "#b14dff", accent: "#c4f53b", strip: "dark", w: 40, h: 204 },
    { bg: "#ff4d00", accent: "#ffffff", strip: "light", w: 46, h: 190 },
    { bg: "#1a1a1a", accent: "#ffd60a", strip: "light", w: 36, h: 210 },
    { bg: "#7cc8ff", accent: "#e8261c", strip: "dark", w: 44, h: 198 },
    { bg: "#9e0e5f", accent: "#ffb800", strip: "dark", w: 40, h: 186 },
  ],
]

/* the card shown when a link to the shelf is shared: the shelf itself, and what it is */
export default function JackboxOpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        background: "#ffffff",
        color: "#161616",
        padding: "0 64px 0 72px",
        borderTop: "24px solid #02ff71",
        borderBottom: "24px solid #e79fff",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", width: 470 }}>
        <div style={{ fontSize: 26, letterSpacing: 5, textTransform: "uppercase" }}>
          jackbox.martin.cam
        </div>
        <div
          style={{
            marginTop: 26,
            fontSize: 96,
            fontWeight: 700,
            letterSpacing: -4,
            lineHeight: 0.95,
          }}
        >
          Game night
        </div>
        <div style={{ marginTop: 26, fontSize: 34, lineHeight: 1.3, color: "#3a3a3a" }}>
          Party games streamed to your browser, for friends.
        </div>
        <div style={{ marginTop: 30, fontSize: 24, color: "#6b6b6b" }}>Sign-in required</div>
      </div>
      <Unit />
    </div>,
    size
  )
}

/* The white cube unit, two by two, on its kick plate. */
function Unit() {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          width: 560,
          padding: 18,
          gap: 16,
          borderRadius: 4,
          background: "linear-gradient(180deg, #ffffff 0%, #fafaf8 60%, #f1f1ee 100%)",
          boxShadow: "0 0 0 1px rgba(0,0,0,0.06), 0 24px 40px -20px rgba(0,0,0,0.45)",
        }}
      >
        {CUBBIES.map((boxes) => (
          <Cubby key={boxes[0].bg} boxes={boxes} />
        ))}
      </div>
      <div
        style={{
          width: 530,
          height: 18,
          borderRadius: "0 0 4px 4px",
          background: "linear-gradient(180deg, #d9d8d3 0%, #ecebe7 30%, #f4f4f1 100%)",
        }}
      />
    </div>
  )
}

function Cubby({ boxes }: Readonly<{ boxes: Box[] }>) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        gap: 3,
        width: 254,
        height: 226,
        paddingBottom: 0,
        borderRadius: 2,
        background: "linear-gradient(180deg, #cfcec9 0%, #e0dfda 22%, #e9e8e4 60%, #edece8 100%)",
      }}
    >
      {boxes.map((box) => (
        <Spine key={box.bg} box={box} />
      ))}
    </div>
  )
}

/* A big box spine out: the strip at the top, a motif, the foot band with a round badge. */
function Spine({ box }: Readonly<{ box: Box }>) {
  const stripBg = box.strip === "light" ? "#ffffff" : "#141414"
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        width: box.w,
        height: box.h,
        background: box.bg,
        borderRadius: 2,
        boxShadow:
          "inset -6px 0 8px -4px rgba(0,0,0,0.25), inset 4px 0 6px -4px rgba(255,255,255,0.5)",
      }}
    >
      <div style={{ width: "100%", height: 16, background: stripBg }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 18 }}>
        <div style={{ width: box.w * 0.55, height: 8, borderRadius: 4, background: box.accent }} />
        <div style={{ width: box.w * 0.55, height: 8, borderRadius: 4, background: box.accent }} />
        <div style={{ width: box.w * 0.35, height: 8, borderRadius: 4, background: box.accent }} />
      </div>
      <div style={{ flexGrow: 1 }} />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: "100%",
          height: 40,
          background: "#141414",
        }}
      >
        <div
          style={{
            width: box.w * 0.5,
            height: box.w * 0.5,
            borderRadius: 999,
            background: box.accent,
          }}
        />
      </div>
    </div>
  )
}
