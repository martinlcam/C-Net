"use client"

import { motion, useReducedMotion } from "framer-motion"
import Link from "next/link"
import { NetworkTopology } from "@/components/ui/network-topology"
import {
  TOPOLOGY_EDGES,
  TOPOLOGY_GROUPS,
  TOPOLOGY_NODES,
  TOPOLOGY_VIEWBOX,
} from "../_data/topology"
import { RaggedP } from "../components/RaggedP"
import { caption, cell, Reveal, Sheet, SheetTitle } from "../components/Sheet"
import { SNAP } from "../components/sheet-styles"

const SKILLS = [
  {
    title: "Frontend",
    items: [
      "React & Next.js",
      "TypeScript",
      "Tailwind CSS",
      "Radix UI",
      "TanStack Query & Zustand",
      "TanStack Router & Start",
      "Vite",
      "Astro",
      "React Native & Expo",
      "Three.js & Phaser",
      "Mapbox & Leaflet",
      "Recharts",
      "shadcn/ui",
    ],
  },
  {
    title: "Backend",
    items: [
      "Bun & Express",
      "PostgreSQL & Drizzle ORM",
      "Redis & BullMQ",
      "REST APIs (tsoa, OpenAPI)",
      "WebSockets & Python",
      "Elysia",
      "AI SDK & MCP",
      "Yjs (realtime sync)",
      "S3 object storage",
      "Rust & Go",
      "Hono",
      "Supabase & Firebase",
      "discord.js",
      "Claude API",
      "Keras & MediaPipe",
    ],
  },
  {
    title: "Infrastructure",
    items: [
      "Proxmox & LXC",
      "ZFS storage",
      "Caddy & Cloudflare Tunnel",
      "systemd & Linux admin",
      "GitHub Actions CI/CD",
      "Kubernetes",
      "Docker Compose",
      "Cloudflare Workers",
      "Vercel",
    ],
  },
  {
    title: "Tools",
    items: [
      "Git & GitHub",
      "Turborepo & Bun",
      "Biome & SonarQube",
      "Storybook & Vitest",
      "Docker (local dev)",
      "oxlint & oxfmt",
      "Knip & ast-grep",
      "Sentry",
    ],
  },
]

type Skill = (typeof SKILLS)[number]

/* a soft card: the chips come in one after another the first time it is seen */
function SkillCard({ skill, index }: Readonly<{ skill: Skill; index: number }>) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className="h-full rounded-lg bg-gc-surface px-5 py-5 transition-colors duration-150 ease-snap hover:bg-gc-surface-hover"
      initial={reduce ? false : "hidden"}
      whileInView="shown"
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ staggerChildren: 0.04, delayChildren: index * 0.05 }}
    >
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-semibold text-lg">{skill.title}</h3>
        <span className={caption}>{String(index + 1).padStart(2, "0")}</span>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {skill.items.map((item) => (
          <motion.li
            key={item}
            className="rounded-full bg-gc-page px-3 py-1 text-gc-ink-soft text-sm"
            variants={{ hidden: { opacity: 0, y: 6 }, shown: { opacity: 1, y: 0 } }}
            transition={{ duration: 0.3, ease: SNAP }}
          >
            {item}
          </motion.li>
        ))}
      </ul>
    </motion.div>
  )
}

/*
 * The bio and the four skill boxes fill the sheet's left two columns, the
 * deployment topology the right two.
 */
export function AboutSection() {
  return (
    <Sheet id="about" rows="lg:grid-rows-[96px_auto_auto_auto]">
      {/* rails: a blue box hangs off the top of the left one, a violet bar
          stands on the inner line of the right one */}
      <div
        className={`${cell} hidden lg:block lg:col-start-1 lg:row-start-1 lg:row-span-4`}
        aria-hidden="true"
      >
        <span className="absolute top-24 -right-px size-11 border border-gc-ink bg-gc-green" />
      </div>
      <div
        className={`${cell} hidden lg:block lg:col-start-6 lg:row-start-1 lg:row-span-4`}
        aria-hidden="true"
      >
        <span className="absolute -left-px bottom-28 h-60 w-11 border border-gc-ink bg-gc-violet" />
      </div>

      <SheetTitle id="about" title="About" note="Bio / Skills / Topology" index="02" />

      {/* personal bio */}
      <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-2 lg:row-start-2`}>
        <Reveal>
          <h3 className={`${caption} mb-5`}>Personal bio</h3>
          <RaggedP
            name="About studies"
            className="mb-3 max-w-[62ch] text-base leading-relaxed text-gc-ink-soft"
          >
            I studied Cognitive Science (COGS), and I'm interested in how the brain gives rise to
            cognition and consciousness. I think brain-computer interfaces are the future of how
            we'll work with computers.
          </RaggedP>
          <RaggedP
            name="About EEG project"
            className="max-w-[62ch] text-base leading-relaxed text-gc-ink-soft"
          >
            I've taken a small first step toward that in{" "}
            <Link href="/bd" className="text-gc-ink underline underline-offset-2">
              my own project
            </Link>
            , which streams my EEG live to this site. The goal is to control my computer with a
            brain harness.
          </RaggedP>
          <RaggedP
            name="About hobbies"
            className="mt-3 max-w-[62ch] text-base leading-relaxed text-gc-ink-soft"
          >
            Away from work I'm usually gaming or playing music. I love playing violin and saxophone.
          </RaggedP>
        </Reveal>
      </div>

      {/* skills: four boxes, two to a column, each holding a soft card */}
      {SKILLS.map((skill, index) => (
        <div
          key={skill.title}
          className={`${cell} p-3 ${index % 2 === 0 ? "lg:col-start-2" : "lg:col-start-3"} ${
            index < 2 ? "lg:row-start-3" : "lg:row-start-4"
          }`}
        >
          <SkillCard skill={skill} index={index} />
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
          <span className="flex shrink-0 items-center border-l border-gc-ink bg-gc-blue px-4 font-mono text-[10px] uppercase tracking-[0.18em] text-gc-ink">
            Self-hosted
          </span>
        </div>
        <div className="flex flex-1 items-center overflow-hidden px-6 py-6">
          <NetworkTopology
            bleed
            nodes={TOPOLOGY_NODES}
            edges={TOPOLOGY_EDGES}
            groups={TOPOLOGY_GROUPS}
            width={TOPOLOGY_VIEWBOX.width}
            height={TOPOLOGY_VIEWBOX.height}
          />
        </div>
        <RaggedP
          name="Deployment topology"
          className="border-t border-gc-ink px-6 py-5 text-sm leading-relaxed text-gc-ink-soft"
        >
          Push to <code className="bg-gc-surface px-1 font-mono text-xs">main</code> and the
          self-hosted runner pulls into the Debian LXC and restarts the Bun services. The EEG bridge
          runs on the Proxmox host and publishes to the LXC's Redis.
        </RaggedP>
        <ul
          className={`${caption} flex flex-wrap gap-x-5 gap-y-2 border-t border-gc-ink px-6 py-3`}
        >
          <li className="flex items-center gap-2">
            <span className="w-5 border-t border-dashed border-gc-heat-2" aria-hidden="true" />
            <span>Live request / pub-sub</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="w-5 border-t border-dashed border-gc-faint" aria-hidden="true" />
            <span>CI and deploy</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="size-2.5 border border-gc-faint bg-gc-surface" aria-hidden="true" />
            <span>Infrastructure boundary</span>
          </li>
        </ul>
      </div>
    </Sheet>
  )
}
