import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Doku 道具: my always-on agent, and why it is built the way it is",
  description:
    "The design decisions behind Doku, a personal agent harness in Rust: an append-only log as the chat, Claude Code as the engine, a guard in front of every tool call, Tailscale-only access, and a second chat that improves and deploys Doku itself.",
  alternates: { canonical: "/doku" },
  openGraph: { title: "Doku 道具: my always-on agent", url: "/doku" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
