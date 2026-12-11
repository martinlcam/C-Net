import { Box, Monitor, Pickaxe } from "lucide-react"
import { SiJellyfin, SiOctoprint, SiPihole, SiRadarr, SiSonarr } from "react-icons/si"

/*
 * What each guest is, so its card can wear a little of it: the service's own mark, one
 * accent colour for the card's edge and traces, and a line saying what runs inside.
 * Matched on the guest's Proxmox name; anything unknown gets a plain box.
 */

export type GuestBrand = {
  /** What runs inside, in a few words. */
  role: string
  /** The accent: the card's top edge, the mark's tint and the traces. */
  accent: string
  /** The top edge when one colour is not enough (the site's three). */
  edge?: string
  mark: React.ReactNode
}

function Tile({
  children,
  className = "",
}: Readonly<{ children: React.ReactNode; className?: string }>) {
  return (
    <span
      aria-hidden
      className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg ${className}`}
    >
      {children}
    </span>
  )
}

/** A tile washed with the card's accent, the mark drawn in the accent itself. */
function Tinted({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Tile className="bg-[color-mix(in_srgb,var(--brand)_12%,white)] text-[var(--brand)]">
      {children}
    </Tile>
  )
}

const DOKU_MARK = (
  <Tile className="bg-[#141414] font-semibold text-[#a57fd3] text-[13px] tracking-tight">道具</Tile>
)

const JELLYFIN_MARK = (
  <Tile className="bg-[#101010]">
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        <linearGradient id="jellyfin-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#aa5cc3" />
          <stop offset="1" stopColor="#00a4dc" />
        </linearGradient>
      </defs>
    </svg>
    <SiJellyfin size={20} style={{ fill: "url(#jellyfin-mark)" }} />
  </Tile>
)

const BRANDS: { match: (name: string) => boolean; brand: GuestBrand }[] = [
  {
    match: (n) => n === "website",
    brand: {
      role: "martin.cam",
      accent: "#a53fcb",
      edge: "linear-gradient(90deg, #02ff71 0 33.3%, #70daed 33.3% 66.6%, #e79fff 66.6%)",
      mark: (
        <Tile className="bg-gc-surface">
          {/* biome-ignore lint/performance/noImgElement: a 36px decorative mark, not worth the image pipeline */}
          <img src="/images/bugcat%20sleep.svg" alt="" className="h-7 w-7 object-contain" />
        </Tile>
      ),
    },
  },
  {
    match: (n) => n === "pihole",
    brand: {
      role: "Pi-hole DNS",
      accent: "#96060c",
      mark: (
        <Tinted>
          <SiPihole size={20} />
        </Tinted>
      ),
    },
  },
  {
    match: (n) => n === "jellyfin",
    brand: { role: "Jellyfin media server", accent: "#7b7fd0", mark: JELLYFIN_MARK },
  },
  {
    match: (n) => n === "arr",
    brand: {
      role: "Sonarr and Radarr",
      accent: "#1d9fd0",
      mark: (
        <Tile className="gap-0.5 bg-[#16202a]">
          <SiSonarr size={14} color="#35c5f4" />
          <SiRadarr size={14} color="#ffc230" />
        </Tile>
      ),
    },
  },
  {
    match: (n) => n === "starpoint",
    brand: {
      role: "World Flipper server",
      accent: "#3a8fd6",
      mark: (
        <Tile>
          {/* biome-ignore lint/performance/noImgElement: a 36px decorative mark, not worth the image pipeline */}
          <img src="/images/guests/world-flipper.png" alt="" className="h-full w-full" />
        </Tile>
      ),
    },
  },
  {
    match: (n) => n === "octoprint",
    brand: {
      role: "OctoPrint for the MK3S",
      accent: "#0f9d00",
      mark: (
        <Tinted>
          <SiOctoprint size={20} />
        </Tinted>
      ),
    },
  },
  {
    match: (n) => n === "doku",
    brand: { role: "Doku agent harness", accent: "#7e49b3", mark: DOKU_MARK },
  },
  {
    match: (n) => n === "doku-dev",
    brand: { role: "Doku's dev workers", accent: "#7e49b3", mark: DOKU_MARK },
  },
  {
    match: (n) => n.startsWith("doku-check"),
    brand: { role: "Doku check runner", accent: "#7e49b3", mark: DOKU_MARK },
  },
  {
    match: (n) => n === "crafty",
    brand: {
      role: "Crafty, Minecraft servers",
      accent: "#4f8a2b",
      mark: (
        <Tinted>
          <Pickaxe size={20} />
        </Tinted>
      ),
    },
  },
]

export function guestBrand(name: string, type: string): GuestBrand {
  const known = BRANDS.find((b) => b.match(name.toLowerCase()))
  if (known) return known.brand
  const Icon = type === "qemu" ? Monitor : Box
  return {
    role: "",
    accent: "#161616",
    mark: (
      <Tile className="bg-gc-surface text-gc-ink-soft">
        <Icon size={20} />
      </Tile>
    ),
  }
}
