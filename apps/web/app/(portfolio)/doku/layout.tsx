import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Doku 道具: design notes on a self-hosted agent harness",
  description:
    "The design decisions behind Doku, a personal agent harness in Rust: an append-only log as the chat, Claude Code as the engine, a policy engine and bubblewrap sandbox in front of every tool call, tailnet-only access, and a second chat that improves and deploys Doku itself.",
  alternates: { canonical: "/doku" },
  openGraph: { title: "Doku 道具: design notes on a self-hosted agent harness", url: "/doku" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
