"use client"

import Link from "next/link"
import { type CSSProperties, useRef } from "react"
import { NetworkTopology } from "@/components/ui/network-topology"
import { useDevicePixel } from "@/lib/use-device-pixel"
import {
  TOPOLOGY_EDGES,
  TOPOLOGY_GROUPS,
  TOPOLOGY_NODES,
  TOPOLOGY_VIEWBOX,
} from "../_data/topology"

const SKILLS = [
  {
    title: "Frontend",
    items: ["React & Next.js", "TypeScript", "Tailwind CSS", "TanStack Query", "Zustand"],
  },
  {
    title: "Backend",
    items: ["Node.js & Express", "PostgreSQL", "Drizzle ORM", "Redis & BullMQ", "REST APIs"],
  },
  { title: "Infrastructure", items: ["Proxmox", "Docker", "Linux Admin", "CI/CD", "Monitoring"] },
  {
    title: "Tools",
    items: ["Git & GitHub", "Biome", "TypeScript Strict", "Bun Runtime", "VS Code"],
  },
]

/* a caption set in the sheet's small spaced mono, as in the hero */
const caption = "font-mono text-[10px] uppercase tracking-[0.18em] text-gc-muted"
const cell = "relative bg-gc-paper"

/*
 * One sheet of white boxes sharing black hairlines, on the hero's own grid
 * (two 6% rails around four equal columns) so its column lines carry on down
 * the page: the boxes are grid cells and the lines are the gap showing the
 * black behind them. The tracks are sized exactly as the hero sizes its own,
 * snapped to whole device pixels, or the lines would land a pixel or two off
 * the hero's. The bio and the four skill boxes fill the left two columns, the
 * deployment topology the right two.
 */
const tracks = {
  "--ab-dp": "1px",
  "--ab-rail": "round(down, 6cqw, var(--ab-dp))",
  "--ab-col":
    "round(down, calc((100cqw - 2 * var(--ab-rail) - 5 * var(--ab-dp)) / 4), var(--ab-dp))",
} as CSSProperties

export function AboutSection() {
  const sheet = useRef<HTMLDivElement>(null)
  useDevicePixel(sheet, "--ab-dp")

  return (
    <section id="about" aria-labelledby="about-title" className="@container">
      <div
        ref={sheet}
        style={tracks}
        className="grid gap-(--ab-dp) border-b border-gc-ink bg-gc-ink text-gc-ink lg:grid-cols-[var(--ab-rail)_repeat(4,var(--ab-col))_auto] lg:grid-rows-[96px_auto_auto_auto]"
      >
        {/* rails: a blue box hangs off the top of the left one, a violet block
          closes the bottom of the right one */}
        <div
          className={`${cell} hidden lg:block lg:col-start-1 lg:row-start-1 lg:row-span-4`}
          aria-hidden="true"
        >
          <span className="absolute top-24 -right-px size-11 border border-gc-ink bg-gc-blue" />
        </div>
        <div
          className={`${cell} hidden lg:block lg:col-start-6 lg:row-start-1 lg:row-span-4`}
          aria-hidden="true"
        >
          <span className="absolute inset-x-0 bottom-0 h-40 border-t border-gc-ink bg-gc-violet" />
        </div>

        {/* top strip: one box across all four columns */}
        <div
          className={`${cell} flex items-end justify-between px-6 py-4 lg:col-start-2 lg:col-span-4 lg:row-start-1`}
        >
          <h2 id="about-title" className="text-5xl font-bold leading-none tracking-tight">
            About
          </h2>
          <p className={`${caption} absolute bottom-3 left-[calc(50%+12px)] hidden lg:block`}>
            Bio / Skills / Topology
          </p>
          <p className={`${caption} absolute top-3 right-3 hidden lg:block`}>02</p>
        </div>

        {/* personal bio */}
        <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-2 lg:row-start-2`}>
          <p className={`${caption} mb-5`}>Personal bio</p>
          <p className="mb-4 max-w-[30ch] text-[27px] font-medium leading-[1.22] tracking-[-0.012em]">
            Cognitive Science by training, building toward brain-computer interfaces.
          </p>
          <p className="mb-3 max-w-[62ch] text-base leading-relaxed text-gc-ink-soft">
            I studied Cognitive Science (COGS), and I'm interested in how the brain gives rise to
            cognition and consciousness. I think brain-computer interfaces are the future of how
            we'll work with computers.
          </p>
          <p className="max-w-[62ch] text-base leading-relaxed text-gc-ink-soft">
            I've taken a small first step toward that in{" "}
            <Link href="/bd" className="text-gc-ink underline underline-offset-2">
              my own project
            </Link>
            , which streams my EEG live to this site. The goal is to control my computer with a
            brain harness.
          </p>
        </div>

        {/* skills: four boxes, two to a column */}
        {SKILLS.map((skill, index) => (
          <div
            key={skill.title}
            className={`${cell} px-6 py-6 ${index % 2 === 0 ? "lg:col-start-2" : "lg:col-start-3"} ${
              index < 2 ? "lg:row-start-3" : "lg:row-start-4"
            }`}
          >
            <div className="mb-4 flex items-baseline justify-between">
              <h3 className="text-lg font-semibold">{skill.title}</h3>
              <span className={caption}>{String(index + 1).padStart(2, "0")}</span>
            </div>
            <ul className="space-y-1.5 text-sm text-gc-ink-soft">
              {skill.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}

        {/* deployment topology */}
        <div
          className={`${cell} flex flex-col lg:col-start-4 lg:col-span-2 lg:row-start-2 lg:row-span-3`}
        >
          <div className="flex items-stretch justify-between border-b border-gc-ink">
            <div className="px-6 py-5">
              <h3 className="text-lg font-semibold">Deployment topology</h3>
              <p className="mt-1 text-sm text-gc-faint">
                Proxmox LXC, Bun, systemd, Cloudflare Tunnel
              </p>
            </div>
            <span className="flex shrink-0 items-center border-l border-gc-ink bg-gc-green px-4 font-mono text-[10px] uppercase tracking-[0.18em] text-gc-ink">
              Self-hosted
            </span>
          </div>
          <div className="flex flex-1 items-center px-6 py-6">
            <NetworkTopology
              nodes={TOPOLOGY_NODES}
              edges={TOPOLOGY_EDGES}
              groups={TOPOLOGY_GROUPS}
              width={TOPOLOGY_VIEWBOX.width}
              height={TOPOLOGY_VIEWBOX.height}
            />
          </div>
          <p className="border-t border-gc-ink px-6 py-5 text-sm leading-relaxed text-gc-ink-soft">
            Push to <code className="bg-gc-surface px-1 font-mono text-xs">main</code> and the
            self-hosted runner pulls into the Debian LXC and restarts the Bun services. The EEG
            bridge runs on the Proxmox host and publishes to the LXC's Redis.
          </p>
          <ul
            className={`${caption} flex flex-wrap gap-x-5 gap-y-2 border-t border-gc-ink px-6 py-3`}
          >
            <li className="flex items-center gap-2">
              <span className="w-5 border-t border-dashed border-gc-heat-2" aria-hidden="true" />
              Live request / pub-sub
            </li>
            <li className="flex items-center gap-2">
              <span className="w-5 border-t border-dashed border-gc-faint" aria-hidden="true" />
              CI and deploy
            </li>
            <li className="flex items-center gap-2">
              <span className="size-2.5 border border-gc-faint bg-gc-surface" aria-hidden="true" />
              Infrastructure boundary
            </li>
          </ul>
        </div>
      </div>
    </section>
  )
}
