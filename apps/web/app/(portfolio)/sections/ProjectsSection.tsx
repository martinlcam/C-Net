"use client"

import { ArrowUpRight } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"
import { BugcatWalker } from "../components/BugcatWalker"
import { DashboardVisual, EegVisual, PegVisual } from "../components/ProjectVisuals"
import { RaggedP } from "../components/RaggedP"
import { caption, cell, Reveal, Sheet, SheetTitle } from "../components/Sheet"

const GITHUB_REPO = "https://github.com/martinlcam/C-Net"

type Project = {
  title: string
  kind: string
  description: string
  technologies: string[]
  href: string
  open: string
  visual: ReactNode
  /** What the moving picture shows, for people who cannot see it. */
  picture: string
  /** Where the box sits on the wide sheet. */
  place: string
}

const projects: Project[] = [
  {
    title: "C-Net Dashboard",
    kind: "Homelab",
    description:
      "A self-hosted homelab dashboard. Includes a personal cloud-storage Vault backed by the Proxmox host's ZFS tank, with chunked resumable uploads, per-user quotas, and signed-URL delivery through Caddy. There is also a Netflix-style media library wired into the *arr stack: Radarr/Sonarr handle requests and downloads while Jellyfin streams movies and TV back with resume support. Plus live VM, container and service monitoring.",
    technologies: [
      "Next.js 16",
      "React 19",
      "TypeScript",
      "Drizzle ORM",
      "Proxmox",
      "ZFS",
      "Redis",
      "Radarr",
      "Sonarr",
      "Jellyfin",
    ],
    href: "/cnet/dashboard",
    open: "Open the dashboard",
    visual: <DashboardVisual />,
    picture: "Dashboard meters for the storage tank, CPU, RAM and media library",
    place: "lg:col-start-2 lg:col-span-2",
  },
  {
    title: "BFIDA*",
    kind: "Heuristic search",
    description:
      "An interactive peg-solitaire solver and visualizer. Implements Bidirectional Breadth-First Iterative-Deepening A* (Barker & Korf, AAAI 2012) to search the state space, with a playable board and a step-by-step animation of the algorithm as it prunes and closes in on a single-peg solution.",
    technologies: ["Next.js 16", "React 19", "TypeScript", "Heuristic Search", "Canvas"],
    href: "/bfida",
    open: "Play it",
    visual: <PegVisual />,
    picture: "A peg solitaire board with one peg jumping another",
    place: "lg:col-start-4",
  },
  {
    title: "BD, Braindance",
    kind: "Neural telemetry",
    description:
      "A real-time neural telemetry readout from a Muse 2 headband. A Python bridge (bleak) streams BLE EEG/IMU data into Redis pub/sub on a Proxmox VM; batched frames fan out over WebSocket to a live oscilloscope, band-power, and contact-quality HUD at ~30 Hz. It is the front end for ML models trained to infer intent and trigger actions.",
    technologies: ["Python", "bleak", "Redis", "WebSocket", "Proxmox", "Next.js 16"],
    href: "/bd",
    open: "Watch it live",
    visual: <EegVisual />,
    picture: "Three live EEG traces scrolling past",
    place: "lg:col-start-5",
  },
]

const pill =
  "group/pill inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-sm font-medium outline-none transition-[background-color,border-color,box-shadow] duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]"
const arrow =
  "size-4 transition-transform duration-150 ease-snap group-hover/pill:translate-x-0.5 group-hover/pill:-translate-y-0.5"

/*
 * Three boxes on the sheet, the homelab twice as wide as the other two. Each
 * opens with a small moving picture of the thing itself, then says what it is
 * and links to the live page.
 */
export function ProjectsSection() {
  return (
    <Sheet id="projects" rows="lg:grid-rows-[96px_auto]">
      <div
        className={`${cell} hidden lg:block lg:col-start-1 lg:row-start-1 lg:row-span-2`}
        aria-hidden="true"
      >
        <span className="absolute top-24 -right-px h-32 w-11 border border-gc-ink bg-gc-blue" />
      </div>
      <div
        className={`${cell} hidden lg:block lg:col-start-6 lg:row-start-1 lg:row-span-2`}
        aria-hidden="true"
      />

      <SheetTitle id="projects" title="Projects" index="03">
        <BugcatWalker />
      </SheetTitle>

      {projects.map((project, index) => (
        <article
          key={project.title}
          className={`${cell} group flex flex-col px-6 py-6 lg:row-start-2 ${project.place}`}
        >
          <Reveal delay={index * 0.06} className="flex flex-1 flex-col">
            <div className="mb-4 flex items-baseline justify-between">
              <span className={caption}>{project.kind}</span>
              <span className={caption}>{String(index + 1).padStart(2, "0")}</span>
            </div>

            {/* the picture lifts a touch when the box is under the pointer */}
            <div
              role="img"
              aria-label={project.picture}
              className="mb-6 h-44 overflow-hidden rounded-lg bg-gc-surface transition-transform duration-150 ease-snap group-hover:-translate-y-1"
            >
              {project.visual}
            </div>

            <h3 className="text-xl font-semibold tracking-tight">{project.title}</h3>
            <RaggedP name={project.title} className="mt-2 text-sm leading-relaxed text-gc-ink-soft">
              {project.description}
            </RaggedP>

            <ul className="mt-5 flex flex-wrap gap-1.5">
              {project.technologies.map((tech) => (
                <li
                  key={tech}
                  className="rounded-full bg-gc-surface px-2.5 py-1 text-xs text-gc-ink-soft"
                >
                  {tech}
                </li>
              ))}
            </ul>

            <div className="mt-auto flex flex-wrap gap-2 pt-7">
              <Link
                href={project.href}
                className={`${pill} bg-gc-ink text-gc-paper hover:bg-gc-ink-soft`}
              >
                {project.open}
                <ArrowUpRight className={arrow} aria-hidden="true" />
              </Link>
              <a
                href={GITHUB_REPO}
                target="_blank"
                rel="noopener noreferrer"
                className={`${pill} border border-gc-surface-hover text-gc-ink hover:border-gc-ink`}
              >
                GitHub
                <ArrowUpRight className={arrow} aria-hidden="true" />
              </a>
            </div>
          </Reveal>
        </article>
      ))}
    </Sheet>
  )
}
