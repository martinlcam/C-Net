import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "How C-Net runs: Proxmox, Bun, and a Cloudflare tunnel",
  description:
    "The self-hosting setup behind this site: a Debian LXC on Proxmox, Bun services under systemd, Caddy, a Cloudflare tunnel, and a self-hosted GitHub Actions runner.",
  alternates: { canonical: "/deployment" },
  openGraph: { title: "How C-Net runs: Proxmox, Bun, and a Cloudflare tunnel", url: "/deployment" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
