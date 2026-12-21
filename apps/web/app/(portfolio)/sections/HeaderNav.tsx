"use client"

import * as NavigationMenu from "@radix-ui/react-navigation-menu"
import {
  Activity,
  BookOpen,
  Bot,
  Brain,
  Gamepad2,
  House,
  KeyboardMusic,
  LayoutGrid,
  type LucideIcon,
  Mail,
  MessageSquare,
  Music,
  Network,
  Package,
  Puzzle,
  Server,
  Trophy,
  User,
  Workflow,
} from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import styles from "./HeaderSection.module.css"

type PreviewLink = { label: string; note: string; href: string; icon: LucideIcon }

type NavItem = {
  title: string
  href: string
  kicker: string
  links: PreviewLink[]
}

const navItems: NavItem[] = [
  {
    title: "Home",
    href: "/",
    kicker: "martin.cam",
    links: [
      {
        label: "Top of the page",
        note: "Back to the top",
        href: "/",
        icon: House,
      },
      {
        label: "How it runs",
        note: "Proxmox, Bun, and a Cloudflare tunnel",
        href: "/deployment",
        icon: Server,
      },
    ],
  },
  {
    title: "About",
    href: "/#about",
    kicker: "Bio / Skills / Topology",
    links: [
      { label: "Personal bio", note: "Who I am and what I'm into", href: "/#about", icon: User },
      {
        label: "Deployment",
        note: "The topology behind this site",
        href: "/deployment",
        icon: Network,
      },
    ],
  },
  {
    title: "Projects",
    href: "/#projects",
    kicker: "Five projects",
    links: [
      {
        label: "C-Net Dashboard",
        note: "Self-hosted homelab: vault, media, monitoring",
        href: "/#projects",
        icon: LayoutGrid,
      },
      {
        label: "BFIDA*",
        note: "A peg-solitaire solver and visualizer",
        href: "/bfida",
        icon: Puzzle,
      },
      {
        label: "BD, Braindance",
        note: "Live EEG from a Muse 2 headband",
        href: "/bd",
        icon: Brain,
      },
      {
        label: "Doku 道具",
        note: "Design notes on a self-hosted agent harness",
        href: "/doku",
        icon: Bot,
      },
      {
        label: "Delay Lama",
        note: "A singing monk synth, ported to the browser",
        href: "/delay-lama",
        icon: Music,
      },
    ],
  },
  {
    title: "Contact",
    href: "/#contact",
    kicker: "Get in touch",
    links: [
      {
        label: "Contact form",
        note: "Name, email, message",
        href: "/#contact",
        icon: MessageSquare,
      },
      {
        label: "Email",
        note: "me@martin.cam",
        href: "mailto:me@martin.cam",
        icon: Mail,
      },
    ],
  },
  {
    title: "BFIDA",
    href: "/bfida",
    kicker: "An interactive demo",
    links: [
      { label: "Play", note: "Try the board yourself", href: "/bfida#play", icon: Gamepad2 },
      {
        label: "Solver",
        note: "Watch the search prune and close in",
        href: "/bfida#solver",
        icon: Workflow,
      },
      { label: "Leaderboard", note: "Recorded scores", href: "/bfida#leaderboard", icon: Trophy },
    ],
  },
  {
    title: "BD",
    href: "/bd",
    kicker: "Braindance / Readout",
    links: [
      {
        label: "Live readout",
        note: "Oscilloscope, band power, contact quality",
        href: "/bd",
        icon: Activity,
      },
      {
        label: "Writeup",
        note: "Putting my brain on the internet",
        href: "/bd/writeup",
        icon: BookOpen,
      },
    ],
  },
  {
    title: "Delay Lama",
    href: "/delay-lama",
    kicker: "A singing monk",
    links: [
      {
        label: "Play the monk",
        note: "Sing from the pad, the keys or MIDI",
        href: "/delay-lama",
        icon: Music,
      },
      {
        label: "Piano roll",
        note: "Write him a tune, a vowel per note",
        href: "/delay-lama#delay-lama-roll",
        icon: KeyboardMusic,
      },
    ],
  },
  {
    title: "Attributions",
    href: "/attributions",
    kicker: "Open source",
    links: [
      {
        label: "All packages",
        note: "Every package, with its license",
        href: "/attributions",
        icon: Package,
      },
    ],
  },
]

/* the gap between the tab strip and the panel, and how close the panel may
   come to the window's edges */
const PANEL_GAP = 16

/**
 * The tab strip, where every tab also opens a preview of where it leads. All
 * previews share one floating panel: Radix owns hover intent, dismissal and
 * the keyboard, the panel resizes and slides to whichever tab is open while
 * its contents slide in the direction of travel. A click still follows the
 * tab's link.
 */
export function HeaderNav() {
  const pathname = usePathname()
  const root = useRef<HTMLDivElement>(null)
  const nav = useRef<HTMLElement>(null)
  const tabs = useRef<(HTMLLIElement | null)[]>([])
  const clicked = useRef(false)

  const [open, setOpen] = useState("")
  // the panel keeps its last tab while it fades out
  const [anchor, setAnchor] = useState<number | null>(null)

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href)

  const changeOpen = (value: string) => {
    // a click follows the link, so it closes the preview instead of toggling it
    const next = clicked.current ? "" : value
    const index = navItems.findIndex((item) => item.href === next)
    if (index >= 0) setAnchor(index)
    setOpen(next)
  }

  // where the open tab sits, handed to the stylesheet for the panel
  const measure = useCallback(() => {
    const rootEl = root.current
    const navEl = nav.current
    const tabEl = anchor === null ? null : tabs.current[anchor]
    const frame = navEl?.offsetParent?.getBoundingClientRect()
    if (!rootEl || !navEl || !tabEl || !frame) return
    const tab = tabEl.getBoundingClientRect()
    rootEl.style.setProperty("--nav-center", `${tab.left + tab.width / 2 - frame.left}px`)
    rootEl.style.setProperty("--nav-top", `${tab.bottom - frame.top + PANEL_GAP}px`)
  }, [anchor])

  useLayoutEffect(() => {
    measure()
  }, [measure])

  useEffect(() => {
    const navEl = nav.current
    if (!navEl) return
    const observer = new ResizeObserver(measure)
    observer.observe(navEl)
    return () => observer.disconnect()
  }, [measure])

  // biome-ignore lint/correctness/useExhaustiveDependencies: closes on every navigation
  useEffect(() => {
    setOpen("")
  }, [pathname])

  return (
    <NavigationMenu.Root asChild value={open} onValueChange={changeOpen} delayDuration={0}>
      <div ref={root} className={styles.menu}>
        <nav ref={nav} aria-label="Primary" className={styles.nav}>
          <NavigationMenu.List className={styles.tabs}>
            {navItems.map((item, index) => {
              const active = isActive(item.href)
              return (
                <NavigationMenu.Item
                  key={item.href}
                  value={item.href}
                  className={styles.tab}
                  ref={(el) => {
                    tabs.current[index] = el
                  }}
                >
                  <NavigationMenu.Trigger asChild>
                    <Link
                      href={item.href}
                      className={styles.tabLink}
                      aria-current={active ? "page" : undefined}
                      onClick={() => {
                        clicked.current = true
                        queueMicrotask(() => {
                          clicked.current = false
                        })
                      }}
                      onFocus={(event) => {
                        // the keyboard gets the preview too; a tap or click does not
                        if (event.currentTarget.matches(":focus-visible")) changeOpen(item.href)
                      }}
                    >
                      {item.title}
                    </Link>
                  </NavigationMenu.Trigger>
                  <NavigationMenu.Content className={styles.content}>
                    <div className={styles.panel}>
                      <div className={styles.panelCard}>
                        <p className={styles.panelKicker}>{item.kicker}</p>
                        <ul className={styles.panelLinks}>
                          {item.links.map((link) => (
                            <li key={link.label}>
                              <NavigationMenu.Link asChild>
                                {link.href.startsWith("/") ? (
                                  <Link href={link.href} className={styles.panelLink}>
                                    <PreviewRow link={link} />
                                  </Link>
                                ) : (
                                  <a href={link.href} className={styles.panelLink}>
                                    <PreviewRow link={link} />
                                  </a>
                                )}
                              </NavigationMenu.Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </NavigationMenu.Content>
                </NavigationMenu.Item>
              )
            })}
          </NavigationMenu.List>
        </nav>

        <NavigationMenu.Viewport className={styles.viewport} />
      </div>
    </NavigationMenu.Root>
  )
}

function PreviewRow({ link }: Readonly<{ link: PreviewLink }>) {
  const Icon = link.icon
  return (
    <>
      <span className={styles.panelIcon}>
        <Icon aria-hidden="true" />
      </span>
      <span className={styles.panelCopy}>
        <span>{link.label}</span>
        <span className={styles.panelNote}>{link.note}</span>
      </span>
    </>
  )
}
