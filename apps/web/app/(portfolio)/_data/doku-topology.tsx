import {
  Cpu,
  Database,
  GitBranch,
  Hammer,
  KeyRound,
  Lightbulb,
  Mail,
  Monitor,
  Network,
  Server,
  Shield,
  Sparkles,
  SquareTerminal,
  Wrench,
} from "lucide-react"
import type { TopoEdge, TopoGroup, TopoNode } from "@/components/ui/network-topology"

/**
 * Doku as it runs, drawn the same way as the C-Net topology: four columns, and rows for what
 * is outside, inside the Doku container, on the Proxmox host and in the house, so every trace
 * is one straight run. Keep to the grid if you move a node.
 *
 *   My devices come in over Tailscale to dokud, which owns the log and hands each turn to
 *   Claude Code. Every tool call Claude Code makes passes the guard before it reaches the
 *   broker's accounts or the tools and lights. GitHub drives the runner that deploys dokud.
 */

export const DOKU_TOPOLOGY_VIEWBOX = { width: 690, height: 590 }

// the right column sits a little in, so its traces clear the group labels in the top-right corners
const COL = [105, 265, 425, 575]
const ROW = { outside: 40, edge: 180, core: 265, below: 350, host: 445, house: 545 }

export const DOKU_TOPOLOGY_GROUPS: TopoGroup[] = [
  { id: "pve", label: "PVE host", x: 20, y: 100, width: 650, height: 390 },
  {
    id: "doku",
    label: "Doku LXC",
    x: 38,
    y: 130,
    width: 614,
    height: 265,
    accent: true,
  },
]

export const DOKU_TOPOLOGY_NODES: TopoNode[] = [
  { id: "devices", label: "devices", icon: <Monitor />, x: COL[0], y: ROW.outside },
  { id: "github", label: "GitHub", icon: <GitBranch />, x: COL[1], y: ROW.outside },
  { id: "claude", label: "Claude", sub: "plan", icon: <Sparkles />, x: COL[2], y: ROW.outside },
  { id: "accounts", label: "accounts", icon: <Mail />, x: COL[3], y: ROW.outside },
  { id: "runner", label: "runner", icon: <Server />, x: COL[1], y: ROW.edge },
  { id: "broker", label: "broker", sub: "tokens", icon: <KeyRound />, x: COL[3], y: ROW.edge },
  { id: "tailscale", label: "Tailscale", icon: <Network />, x: COL[0], y: ROW.core },
  { id: "dokud", label: "dokud", sub: "core", icon: <Cpu />, x: COL[1], y: ROW.core, accent: true },
  { id: "engine", label: "Claude Code", icon: <SquareTerminal />, x: COL[2], y: ROW.core },
  { id: "guard", label: "guard", icon: <Shield />, x: COL[3], y: ROW.core },
  { id: "log", label: "log", sub: "SQLite", icon: <Database />, x: COL[1], y: ROW.below },
  { id: "tools", label: "tools", icon: <Wrench />, x: COL[3], y: ROW.below },
  { id: "dev", label: "doku-dev", icon: <Hammer />, x: COL[2], y: ROW.host },
  { id: "lights", label: "lights", icon: <Lightbulb />, x: COL[3], y: ROW.house },
]

export const DOKU_TOPOLOGY_EDGES: TopoEdge[] = [
  // Control plane: a push to main runs the deploy inside the container, which restarts dokud.
  { from: "github", to: "runner", kind: "control" },
  { from: "runner", to: "dokud", kind: "control" },

  // My devices reach the daemon only over the tailnet.
  { from: "devices", to: "tailscale" },
  { from: "tailscale", to: "dokud" },

  // dokud writes everything to its log and hands each turn to the engine.
  { from: "dokud", to: "log" },
  { from: "dokud", to: "engine" },

  // The engine talks to the model, and hands coding jobs to workers on doku-dev.
  { from: "engine", to: "claude" },
  { from: "engine", to: "dev" },

  // Every tool call passes the guard; tokens stay with the broker, outside the box.
  { from: "engine", to: "guard" },
  { from: "guard", to: "broker" },
  { from: "broker", to: "accounts" },
  { from: "guard", to: "tools" },
  { from: "tools", to: "lights" },
]
