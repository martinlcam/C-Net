"use client"

import { ArrowUpRight } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import type { ReactNode } from "react"
import { BugcatWalker } from "../components/BugcatWalker"
import { DashboardVisual, EegVisual, LamaVisual, PegVisual } from "../components/ProjectVisuals"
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
  /** The public repo; left out for a private one. */
  repo?: string
  /** Across the whole sheet, with the picture beside the words instead of above them. */
  wide?: boolean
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
    place: "lg:col-start-2 lg:col-span-2 lg:row-start-2",
    repo: GITHUB_REPO,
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
    place: "lg:col-start-4 lg:row-start-2",
    repo: GITHUB_REPO,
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
    place: "lg:col-start-5 lg:row-start-2",
    repo: GITHUB_REPO,
  },
  {
    title: "Doku 道具",
    kind: "Agent harness",
    description:
      "A self-hosted agent harness in Rust. One daemon in an LXC container keeps a perpetual chat in an event-sourced SQLite log, drives Claude Code on my subscription, and runs every tool call through a policy engine and a bubblewrap sandbox before it reaches my mail, bank exports or lights. Tailnet-only, with a native GPUI client and a CLI; a second chat reviews, merges and deploys changes to its own code.",
    technologies: ["Rust", "GPUI", "SQLite", "Claude Code", "bubblewrap", "Tailscale", "Proxmox"],
    href: "/doku",
    open: "Read how it's built",
    visual: (
      <Image
        src="/images/doku/desk-guard.webp"
        alt=""
        fill
        sizes="(min-width: 1024px) 560px, 100vw"
        className="object-cover object-left-top"
      />
    ),
    picture: "The Doku desk app, holding a delete until I allow it",
    place: "lg:col-start-2 lg:col-span-4 lg:row-start-3",
    wide: true,
  },
  {
    title: "Delay Lama",
    kind: "Audio",
    description:
      "A singing monk in the browser. MonkSynth, the open-source FOF vocal synth after AudioNerdz's 2002 Delay Lama plugin, ported line by line from C to a TypeScript AudioWorklet and checked against the native engine sample for sample. It sits behind the classic monk panel, plays from Web MIDI, the keyboard or the on-screen keys, and comes with a small piano roll that sets a vowel per note and exports WAV.",
    technologies: ["TypeScript", "Web Audio", "AudioWorklet", "Web MIDI", "DSP", "Next.js 16"],
    href: "/delay-lama",
    open: "Play the monk",
    visual: <LamaVisual />,
    picture: "The classic Delay Lama monk, blinking and glancing about",
    place: "lg:col-start-2 lg:col-span-4 lg:row-start-4",
    repo: GITHUB_REPO,
    wide: true,
  },
]

const pill =
  "group/pill inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-sm font-medium outline-none transition-[background-color,border-color,box-shadow] duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]"
const arrow =
  "size-4 transition-transform duration-150 ease-snap group-hover/pill:translate-x-0.5 group-hover/pill:-translate-y-0.5"

/*
 * Three boxes on the sheet, the homelab twice as wide as the other two, then
 * Doku and Delay Lama each across a whole row under them. Each opens with a picture of the thing
 * itself, then says what it is and links to its page.
 */
export function ProjectsSection() {
  return (
    <Sheet id="projects" rows="lg:grid-rows-[96px_auto_auto_auto]">
      <div
        className={`${cell} hidden lg:block lg:col-start-1 lg:row-start-1 lg:row-span-4`}
        aria-hidden="true"
      >
        <span className="absolute top-24 -right-px h-32 w-11 border border-gc-ink bg-gc-blue" />
      </div>
      <div
        className={`${cell} hidden lg:block lg:col-start-6 lg:row-start-1 lg:row-span-4`}
        aria-hidden="true"
      />

      <SheetTitle id="projects" title="Projects" index="03">
        <BugcatWalker />
      </SheetTitle>

      {projects.map((project, index) => (
        <article
          key={project.title}
          className={`${cell} group flex flex-col px-6 py-6 ${project.place}`}
        >
          <Reveal
            delay={index * 0.06}
            className={`flex flex-1 flex-col ${project.wide ? "lg:grid lg:grid-cols-2 lg:gap-x-8" : ""}`}
          >
            <div className="flex flex-col">
              <div className="mb-4 flex items-baseline justify-between">
                <span className={caption}>{project.kind}</span>
                <span className={caption}>{String(index + 1).padStart(2, "0")}</span>
              </div>

              {/* the picture lifts a touch when the box is under the pointer */}
              <div
                role="img"
                aria-label={project.picture}
                className={`relative mb-6 h-44 overflow-hidden rounded-lg bg-gc-surface transition-transform duration-150 ease-snap group-hover:-translate-y-1 ${project.wide ? "lg:mb-0 lg:h-72" : ""}`}
              >
                {project.visual}
              </div>
            </div>

            <div className="flex flex-1 flex-col">
              <h3 className="text-xl font-semibold tracking-tight">{project.title}</h3>
              <RaggedP
                name={project.title}
                className="mt-2 text-sm leading-relaxed text-gc-ink-soft"
              >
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
                {project.repo && (
                  <a
                    href={project.repo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${pill} border border-gc-surface-hover text-gc-ink hover:border-gc-ink`}
                  >
                    GitHub
                    <ArrowUpRight className={arrow} aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          </Reveal>
        </article>
      ))}
    </Sheet>
  )
}
