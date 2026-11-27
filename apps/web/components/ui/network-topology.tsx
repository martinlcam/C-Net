"use client"

import { motion, useReducedMotion } from "framer-motion"
import * as React from "react"

/**
 * A responsive, schematic network-topology renderer.
 *
 * Why this exists instead of a generic node graph: it renders as a single
 * `viewBox` SVG so it scales to whatever container holds it (never clipped),
 * and every label lives *inside* its card — so labels can never collide with
 * other nodes the way externally-positioned labels do.
 *
 * It is drawn quietly: white rounded cards with a grey icon chip on a dot
 * grid, soft grey boundaries, and connectors that end in small dots on the
 * cards they join.
 *
 * Two trace kinds carry meaning:
 *   • data    — violet dashes that flow along the trace (live request / pub-sub)
 *   • control — grey dashes, static (CI / deploy control plane)
 */

type Side = "left" | "right" | "top" | "bottom"

type TopoNode = {
  id: string
  label: string
  /** secondary text rendered dimmer, e.g. a port */
  sub?: string
  icon?: React.ReactElement
  /** centre of the pill in viewBox units */
  x: number
  y: number
  /** ring the node (e.g. a hub) in the accent violet */
  accent?: boolean
}

type TopoEdge = {
  from: string
  to: string
  kind?: "data" | "control"
  /** force the exit/entry sides instead of auto-picking by dominant axis */
  fromSide?: Side
  toSide?: Side
  /** orthogonal guide points the trace must pass through (viewBox units) */
  waypoints?: Array<{ x: number; y: number }>
}

type TopoGroup = {
  id: string
  label?: string
  x: number
  y: number
  width: number
  height: number
  accent?: boolean
}

type NetworkTopologyProps = {
  nodes: TopoNode[]
  edges: TopoEdge[]
  groups?: TopoGroup[]
  /** viewBox dimensions; the SVG itself fills 100% of its parent's width */
  width?: number
  height?: number
  className?: string
  /** Run the dot grid out past the drawing, to fill a taller or wider box that clips it. */
  bleed?: boolean
}

type Point = { x: number; y: number }

const CARD_H = 34
const FONT = 6.3 // approx advance per char at 12px
const CHIP = 22
const ICON = 13
/* how far each elbow in a trace is rounded off */
const BEND = 8
const BLEED = 16 * 60

const INK = "var(--color-gc-ink)"
const FAINT = "var(--color-gc-faint)"
const PAPER = "var(--color-gc-paper)"
const SURFACE = "var(--color-gc-surface)"
const CHIP_FILL = "var(--color-gc-surface-hover)"
const FLOW = "var(--color-gc-heat-2)"
const SANS = "var(--font-satoshi), system-ui, sans-serif"
const SNAP = [0.22, 1, 0.36, 1] as const

function cardWidth(n: TopoNode) {
  const text = n.sub ? `${n.label}  ${n.sub}` : n.label
  const chipW = n.icon ? CHIP + 8 : 0
  return Math.max(72, Math.round(chipW + text.length * FONT + 24))
}

/* straight runs joined by quarter-round elbows */
function roundedPath(pts: Point[]) {
  let d = `M ${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1]
    const corner = pts[i]
    const next = pts[i + 1]
    const inLen = Math.hypot(corner.x - prev.x, corner.y - prev.y)
    const outLen = Math.hypot(next.x - corner.x, next.y - corner.y)
    const r = Math.min(BEND, inLen / 2, outLen / 2)
    const before = {
      x: corner.x - ((corner.x - prev.x) / inLen) * r,
      y: corner.y - ((corner.y - prev.y) / inLen) * r,
    }
    const after = {
      x: corner.x + ((next.x - corner.x) / outLen) * r,
      y: corner.y + ((next.y - corner.y) / outLen) * r,
    }
    d += ` L ${before.x} ${before.y} Q ${corner.x} ${corner.y} ${after.x} ${after.y}`
  }
  const last = pts[pts.length - 1]
  return `${d} L ${last.x} ${last.y}`
}

/* the sides two cards turn to each other: [leaving the first, entering the second] */
function facingSides(dx: number, dy: number): [Side, Side] {
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? ["right", "left"] : ["left", "right"]
  return dy > 0 ? ["bottom", "top"] : ["top", "bottom"]
}

/* one jog, halfway along the axis the trace leaves on; none if the ends line up */
function jog(start: Point, end: Point, fromSide: Side): Point[] {
  if (start.x === end.x || start.y === end.y) return []
  if (fromSide === "left" || fromSide === "right") {
    const midX = (start.x + end.x) / 2
    return [
      { x: midX, y: start.y },
      { x: midX, y: end.y },
    ]
  }
  const midY = (start.y + end.y) / 2
  return [
    { x: start.x, y: midY },
    { x: end.x, y: midY },
  ]
}

export function NetworkTopology({
  nodes,
  edges,
  groups,
  width = 690,
  height = 500,
  className,
  bleed = false,
}: Readonly<NetworkTopologyProps>) {
  const reduce = useReducedMotion()
  const gridId = React.useId()

  const layout = React.useMemo(() => {
    const map = new Map<string, TopoNode & { w: number; h: number }>()
    for (const n of nodes) map.set(n.id, { ...n, w: cardWidth(n), h: CARD_H })
    return map
  }, [nodes])

  const anchor = React.useCallback(
    (id: string, side: Side) => {
      const n = layout.get(id)
      if (!n) return { x: 0, y: 0 }
      const hx = n.w / 2
      const hy = n.h / 2
      switch (side) {
        case "left":
          return { x: n.x - hx, y: n.y }
        case "right":
          return { x: n.x + hx, y: n.y }
        case "top":
          return { x: n.x, y: n.y - hy }
        case "bottom":
          return { x: n.x, y: n.y + hy }
      }
    },
    [layout]
  )

  const route = React.useCallback(
    (edge: TopoEdge): Point[] => {
      const from = layout.get(edge.from)
      const to = layout.get(edge.to)
      if (!from || !to) return []

      const [facingOut, facingIn] = facingSides(to.x - from.x, to.y - from.y)
      const fromSide = edge.fromSide ?? facingOut
      const start = anchor(edge.from, fromSide)
      const end = anchor(edge.to, edge.toSide ?? facingIn)

      const pts: Point[] = [start]
      if (edge.waypoints && edge.waypoints.length > 0) {
        pts.push(...edge.waypoints)
      } else {
        pts.push(...jog(start, end, fromSide))
      }
      pts.push(end)
      return pts
    },
    [anchor, layout]
  )

  return (
    <div className={className} style={{ width: "100%" }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height="auto"
        preserveAspectRatio="xMidYMid meet"
        style={{ display: "block", overflow: "visible" }}
        role="img"
        aria-label="Deployment network topology"
      >
        <defs>
          <pattern id={gridId} width={16} height={16} patternUnits="userSpaceOnUse">
            <circle cx={1} cy={1} r={0.8} fill={FAINT} fillOpacity={0.3} />
          </pattern>
        </defs>
        {/* the bleed is in whole grid steps, so the dots stay where they were */}
        <rect
          x={bleed ? -BLEED : 0}
          y={bleed ? -BLEED : 0}
          width={width + (bleed ? BLEED * 2 : 0)}
          height={height + (bleed ? BLEED * 2 : 0)}
          fill={`url(#${gridId})`}
        />

        {/* Boundary boxes — infrastructure, drawn behind everything. Labels
            sit top-right, where no trace crosses them */}
        {groups?.map((g) => (
          <g key={`g-${g.id}`}>
            <rect
              x={g.x}
              y={g.y}
              width={g.width}
              height={g.height}
              rx={12}
              fill={g.accent ? SURFACE : PAPER}
              fillOpacity={g.accent ? 0.75 : 0.6}
              stroke={FAINT}
              strokeOpacity={0.3}
              strokeWidth={1}
            />
            {g.label && (
              <text
                x={g.x + g.width - 14}
                y={g.y + 19}
                textAnchor="end"
                fill={FAINT}
                fontFamily={SANS}
                fontSize={10.5}
                fontWeight={500}
              >
                {g.label}
              </text>
            )}
          </g>
        ))}

        {/* Traces */}
        {edges.map((edge) => {
          const pts = route(edge)
          if (pts.length === 0) return null
          const d = roundedPath(pts)
          const control = edge.kind === "control"
          const stroke = control ? FAINT : FLOW
          return (
            <g key={`e-${edge.from}-${edge.to}`}>
              <motion.path
                d={d}
                fill="none"
                stroke={stroke}
                strokeOpacity={control ? 0.55 : 1}
                strokeWidth={1.2}
                strokeDasharray="3 3"
                animate={control || reduce ? undefined : { strokeDashoffset: [0, -6] }}
                transition={{ duration: 0.6, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
              />
              {[pts[0], pts[pts.length - 1]].map((p) => (
                <circle
                  key={`${p.x}-${p.y}`}
                  cx={p.x}
                  cy={p.y}
                  r={3}
                  fill={PAPER}
                  stroke={control ? "var(--color-gc-bevel-light)" : stroke}
                  strokeWidth={1.2}
                />
              ))}
            </g>
          )
        })}

        {/* Cards */}
        {nodes.map((n, i) => {
          const node = layout.get(n.id)
          if (!node) return null
          const x = n.x - node.w / 2
          const y = n.y - node.h / 2
          const chipX = x + 6
          const textX = n.icon ? chipX + CHIP + 8 : x + 12
          return (
            <motion.g
              key={`n-${n.id}`}
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03, duration: 0.3, ease: SNAP }}
            >
              {n.accent && (
                <rect
                  x={x - 4}
                  y={y - 4}
                  width={node.w + 8}
                  height={node.h + 8}
                  rx={12}
                  fill={FLOW}
                  fillOpacity={0.16}
                />
              )}
              <rect
                x={x}
                y={y}
                width={node.w}
                height={node.h}
                rx={8}
                fill={PAPER}
                stroke={n.accent ? FLOW : "var(--color-gc-bevel-light)"}
                strokeWidth={1}
              />
              {n.icon && (
                <>
                  <rect
                    x={chipX}
                    y={n.y - CHIP / 2}
                    width={CHIP}
                    height={CHIP}
                    rx={5}
                    fill={CHIP_FILL}
                  />
                  <g
                    transform={`translate(${chipX + (CHIP - ICON) / 2} ${n.y - ICON / 2})`}
                    style={{ color: FAINT }}
                  >
                    {React.cloneElement(n.icon, {
                      width: ICON,
                      height: ICON,
                      className: "",
                    } as Record<string, unknown>)}
                  </g>
                </>
              )}
              <text
                x={textX}
                y={n.y + 4}
                fontFamily={SANS}
                fontSize={12}
                fontWeight={500}
                fill={INK}
              >
                {n.label}
                {n.sub && (
                  <tspan fill={FAINT} fontWeight={400}>
                    {"  "}
                    {n.sub}
                  </tspan>
                )}
              </text>
            </motion.g>
          )
        })}
      </svg>
    </div>
  )
}

export type { TopoNode, TopoEdge, TopoGroup, NetworkTopologyProps }
