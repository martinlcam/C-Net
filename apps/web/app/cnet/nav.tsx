"use client"

import { motion } from "framer-motion"
import {
  Activity,
  Film,
  FolderOpen,
  LayoutGrid,
  type LucideIcon,
  Palette,
  Plug,
  Server,
  Shield,
  Star,
  Trash2,
} from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useId } from "react"
import { caption, SNAP } from "./dashboard/_components/dash-page"

type Item = { href: string; label: string; icon: LucideIcon; exact?: boolean }
type Group = { title?: string; items: Item[] }

/*
 * The sidebar's links. One soft grey pill marks the current page and slides
 * to whichever row is opened next.
 */
export function CnetNav({ role, onNavigate }: { role?: string; onNavigate?: () => void }) {
  const pathname = usePathname()
  const marker = useId()
  const isSuper = role === "super"

  const groups: Group[] = [
    {
      items: [
        { href: "/cnet/dashboard", label: "Overview", icon: LayoutGrid, exact: true },
        { href: "/cnet/dashboard/infrastructure/proxmox", label: "Proxmox", icon: Server },
        { href: "/cnet/dashboard/monitoring", label: "Monitoring", icon: Activity },
        { href: "/cnet/dashboard/media", label: "Media", icon: Film },
      ],
    },
    {
      title: "Storage",
      items: [
        { href: "/cnet/dashboard/files", label: "Files", icon: FolderOpen },
        { href: "/cnet/dashboard/starred", label: "Starred", icon: Star },
        { href: "/cnet/dashboard/colored", label: "Colored", icon: Palette },
        { href: "/cnet/dashboard/trash", label: "Trash", icon: Trash2 },
        ...(isSuper ? [{ href: "/cnet/dashboard/admin", label: "Admin", icon: Shield }] : []),
      ],
    },
    ...(isSuper
      ? [
          {
            title: "Settings",
            items: [
              { href: "/cnet/dashboard/settings/integrations", label: "Integrations", icon: Plug },
            ],
          },
        ]
      : []),
  ]

  return (
    <nav aria-label="Dashboard" className="flex flex-col gap-5 px-3 py-2">
      {groups.map((group) => (
        <div key={group.title ?? "main"}>
          {group.title && <p className={`${caption} px-3 pb-2`}>{group.title}</p>}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = item.exact ? pathname === item.href : pathname.startsWith(item.href)
              const Icon = item.icon
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm outline-none transition-colors duration-150 ease-snap focus-visible:bg-gc-surface ${
                      active ? "text-gc-ink" : "text-gc-faint hover:text-gc-ink"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`${marker}-row`}
                        className="absolute inset-0 rounded-lg bg-gc-surface-hover"
                        transition={{ duration: 0.3, ease: SNAP }}
                      />
                    )}
                    <Icon className="relative size-4" aria-hidden="true" />
                    <span className="relative">{item.label}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}
