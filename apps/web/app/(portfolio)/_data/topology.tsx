import {
  Activity,
  Cloud,
  Cog,
  Cpu,
  Database,
  GitBranch,
  Globe,
  HardDrive,
  Network,
  Radio,
  Server,
  Shield,
} from "lucide-react"
import type { TopoEdge, TopoGroup, TopoNode } from "@/components/ui/network-topology"

/**
 * The one canonical C-Net deployment topology, rendered identically in the
 * About card and the full deployment writeup. Everything sits on a grid of
 * four columns and six rows so every trace is a straight line or one elbow
 * and none overlaps a box — keep to the grid if you move a node.
 *
 *   PVE HOST ⊃ PROXMOX LXC. Cloudflare tunnels down into Caddy, which fans
 *   out to realtime/api/web. Redis is the pub/sub hub in the lower row; the
 *   EEG bridge lives on the host and publishes up across the LXC boundary.
 */

export const TOPOLOGY_VIEWBOX = { width: 690, height: 500 }

const COL = [105, 265, 425, 585]
const ROW = { outside: 40, edge: 180, services: 265, stores: 350, host: 445 }

export const TOPOLOGY_GROUPS: TopoGroup[] = [
  { id: "pve", label: "PVE host", x: 20, y: 100, width: 650, height: 385 },
  {
    id: "lxc",
    label: "Proxmox LXC · Debian 12",
    x: 38,
    y: 130,
    width: 614,
    height: 270,
    accent: true,
  },
]

export const TOPOLOGY_NODES: TopoNode[] = [
  { id: "github", label: "GitHub", icon: <GitBranch />, x: COL[0], y: ROW.outside },
  { id: "ci", label: "CI checks", icon: <Cpu />, x: COL[1], y: ROW.outside },
  { id: "cf", label: "Cloudflare", icon: <Cloud />, x: COL[2], y: ROW.outside },
  { id: "runner", label: "runner", icon: <Server />, x: COL[0], y: ROW.edge },
  { id: "caddy", label: "Caddy", icon: <Network />, x: COL[2], y: ROW.edge },
  { id: "workers", label: "workers", icon: <Cog />, x: COL[0], y: ROW.services },
  {
    id: "realtime",
    label: "realtime",
    sub: ":4002",
    icon: <Radio />,
    x: COL[1],
    y: ROW.services,
  },
  { id: "api", label: "api", sub: ":4000", icon: <Shield />, x: COL[2], y: ROW.services },
  { id: "web", label: "web", sub: ":3001", icon: <Globe />, x: COL[3], y: ROW.services },
  {
    id: "redis",
    label: "Redis",
    sub: "pub/sub",
    icon: <HardDrive />,
    x: COL[1],
    y: ROW.stores,
    accent: true,
  },
  { id: "postgres", label: "Postgres", icon: <Database />, x: COL[3], y: ROW.stores },
  { id: "bridge", label: "EEG bridge", icon: <Activity />, x: COL[1], y: ROW.host },
]

export const TOPOLOGY_EDGES: TopoEdge[] = [
  // Control plane — dashed, static: push to main → runner builds & restarts the services.
  { from: "github", to: "ci", kind: "control" },
  { from: "github", to: "runner", kind: "control" },
  { from: "runner", to: "workers", kind: "control" },

  // Data plane — ingress: Cloudflare tunnel → Caddy → the three HTTP services.
  { from: "cf", to: "caddy" },
  { from: "caddy", to: "realtime", fromSide: "bottom", toSide: "top" },
  { from: "caddy", to: "api" },
  { from: "caddy", to: "web", fromSide: "bottom", toSide: "top" },

  // Data plane — the dashboard consumes the api, same-origin.
  { from: "web", to: "api" },

  // Data plane — api owns Postgres, produces/reads the Redis bus.
  { from: "api", to: "postgres", fromSide: "bottom", toSide: "top" },
  {
    from: "api",
    to: "redis",
    fromSide: "bottom",
    toSide: "right",
    waypoints: [{ x: COL[2], y: ROW.stores }],
  },

  // Data plane — Redis pub/sub hub.
  { from: "realtime", to: "redis" },
  {
    from: "workers",
    to: "redis",
    fromSide: "bottom",
    toSide: "left",
    waypoints: [{ x: COL[0], y: ROW.stores }],
  },

  // Data plane — bridge publishes EEG frames up across the LXC boundary (one way).
  { from: "bridge", to: "redis" },
]
