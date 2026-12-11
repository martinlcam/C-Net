import { Box, Monitor, Pickaxe } from "lucide-react"
import { SiJellyfin, SiPihole, SiRadarr, SiSonarr } from "react-icons/si"
import { dotGothic, notoSans, roboto, sourceSans } from "./guest-fonts"

/*
 * What each guest is, so its card can look like it: the service's own mark, the same mark
 * (or its artwork) behind the card, its interface's ground colour and typeface, one accent
 * for a soft wash and the traces, and a line saying what runs inside. Matched on the guest's Proxmox name; anything
 * unknown gets a plain box and no backdrop.
 */

export type GuestBrand = {
  /** What runs inside, in a few words. */
  role: string
  /** The accent: the card's wash, the mark's tint and the traces. */
  accent: string
  /** The wash when one colour is not enough (the site's three). */
  wash?: string
  mark: React.ReactNode
  /** The mark again at the card's height, sat behind its right side; the card fades it. */
  backdrop?: React.ReactNode
  /** How strongly the backdrop shows, for artwork that should read as a picture. */
  backdropOpacity?: number
  /** The ground of the service's own interface, when that is dark: the card turns over to match. */
  dark?: string
  /** The typeface and weight of the guest's name, when the service has one of its own. */
  nameClass?: string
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
    <Tile className="bg-[color-mix(in_srgb,var(--brand)_20%,transparent)] text-[var(--brand)]">
      {children}
    </Tile>
  )
}

/** A picture from /public as a mark or a backdrop; decorative either way. */
function Picture({ src, className }: Readonly<{ src: string; className: string }>) {
  // biome-ignore lint/performance/noImgElement: a decorative mark, not worth the image pipeline
  return <img src={src} alt="" className={className} />
}

const BACKDROP = 210

function jellyfin(size: number, id: string) {
  return (
    <>
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#aa5cc3" />
            <stop offset="1" stopColor="#00a4dc" />
          </linearGradient>
        </defs>
      </svg>
      <SiJellyfin size={size} style={{ fill: `url(#${id})` }} />
    </>
  )
}

const DOKU = {
  accent: "#a57fd3",
  dark: "#1e1e1e",
  nameClass: "font-mono font-semibold",
  mark: (
    <Tile className="bg-[#141414] font-semibold text-[#a57fd3] text-[13px] tracking-tight">
      道具
    </Tile>
  ),
  backdrop: (
    <span className="block font-semibold text-[#a57fd3] text-[150px] leading-none tracking-tighter">
      道具
    </span>
  ),
}

const BRANDS: { match: (name: string) => boolean; brand: GuestBrand }[] = [
  {
    match: (n) => n === "website",
    brand: {
      role: "martin.cam",
      accent: "#a53fcb",
      wash: "linear-gradient(100deg, transparent 35%, rgb(2 255 113 / 0.07) 60%, rgb(112 218 237 / 0.09) 80%, rgb(231 159 255 / 0.13))",
      mark: (
        <Tile className="bg-gc-page">
          <Picture src="/images/bugcat%20sleep.svg" className="h-7 w-7 object-contain" />
        </Tile>
      ),
      backdrop: <Picture src="/images/bugcat%20sleep.svg" className="h-[230px] w-auto" />,
    },
  },
  {
    match: (n) => n === "pihole",
    brand: {
      role: "Pi-hole DNS",
      accent: "#f60d1a",
      dark: "#222d32",
      nameClass: sourceSans.className,
      mark: (
        <Tinted>
          <SiPihole size={20} />
        </Tinted>
      ),
      backdrop: <SiPihole size={BACKDROP} color="#f60d1a" />,
    },
  },
  {
    match: (n) => n === "jellyfin",
    brand: {
      role: "Jellyfin media server",
      accent: "#00a4dc",
      dark: "#101010",
      nameClass: notoSans.className,
      wash: "linear-gradient(100deg, transparent 35%, rgb(170 92 195 / 0.16) 65%, rgb(0 164 220 / 0.2))",
      backdropOpacity: 0.2,
      mark: <Tile className="bg-[#1c1c1c]">{jellyfin(20, "jellyfin-mark")}</Tile>,
      backdrop: jellyfin(BACKDROP, "jellyfin-backdrop"),
    },
  },
  {
    match: (n) => n === "arr",
    brand: {
      role: "Sonarr and Radarr",
      accent: "#35c5f4",
      dark: "#2a2a2a",
      nameClass: roboto.className,
      mark: (
        <Tile className="gap-0.5 bg-[#1b1b1b]">
          <SiSonarr size={14} color="#35c5f4" />
          <SiRadarr size={14} color="#ffc230" />
        </Tile>
      ),
      backdrop: (
        <span className="flex items-center">
          <SiSonarr size={BACKDROP - 30} color="#35c5f4" />
          <SiRadarr size={BACKDROP - 30} color="#ffc230" className="-ml-10" />
        </span>
      ),
    },
  },
  {
    match: (n) => n === "starpoint",
    brand: {
      role: "World Flipper server",
      accent: "#3a8fd6",
      nameClass: `${dotGothic.className} text-xl`,
      wash: "linear-gradient(100deg, transparent 30%, rgb(120 215 240 / 0.22) 60%, rgb(255 236 150 / 0.22) 80%, rgb(245 150 220 / 0.26))",
      backdropOpacity: 0.42,
      mark: (
        <Tile>
          <Picture src="/images/guests/world-flipper.png" className="h-full w-full" />
        </Tile>
      ),
      backdrop: (
        <Picture src="/images/guests/world-flipper-art.png" className="h-[300px] w-[300px]" />
      ),
    },
  },
  {
    match: (n) => n === "octoprint",
    brand: {
      role: "Prusa MK3S, through OctoPrint",
      accent: "#fa6831",
      dark: "#161616",
      nameClass: "font-bold",
      backdropOpacity: 0.22,
      mark: (
        <Tile className="bg-gc-page">
          <Picture src="/images/guests/prusa-printer.png" className="h-7 w-7 object-contain" />
        </Tile>
      ),
      backdrop: <Picture src="/images/guests/prusa.svg" className="mr-10 h-[60px] w-auto" />,
    },
  },
  {
    match: (n) => n === "doku",
    brand: { role: "Doku agent harness", ...DOKU },
  },
  {
    match: (n) => n === "doku-dev",
    brand: { role: "Doku's dev workers", ...DOKU },
  },
  {
    match: (n) => n.startsWith("doku-check"),
    brand: { role: "Doku check runner", ...DOKU },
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
      backdrop: <Pickaxe size={BACKDROP} color="#4f8a2b" strokeWidth={1.5} />,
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
      <Tile className="bg-gc-page text-gc-ink-soft">
        <Icon size={20} />
      </Tile>
    ),
  }
}
