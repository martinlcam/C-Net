import { pageMetadata } from "@/lib/page-metadata"

export const metadata = pageMetadata({
  title: "How C-Net runs: Proxmox, Bun, and a Cloudflare tunnel",
  cardTitle: "How C-Net runs: Proxmox, Bun, and a Cloudflare tunnel",
  description:
    "The self-hosting setup behind this site: a Debian LXC on Proxmox, Bun services under systemd, Caddy, a Cloudflare tunnel, and a self-hosted GitHub Actions runner.",
  path: "/deployment",
})

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
