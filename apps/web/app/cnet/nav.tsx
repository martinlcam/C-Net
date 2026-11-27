"use client"

import {
  Activity,
  Film,
  FolderOpen,
  HardDrive,
  LayoutDashboard,
  Palette,
  Settings,
  Shield,
  Star,
  Trash2,
  Wrench,
} from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Button } from "@/stories/button/button"

type Item = { href: string; label: string; icon: typeof FolderOpen }

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  collapsed,
  onNavigate,
}: Item & { active: boolean; collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
    >
      <Button
        variant="ghost"
        className={`w-full gap-2 ${collapsed ? "justify-center px-0" : "justify-start"} ${active ? "bg-gc-surface" : ""}`}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {collapsed ? null : label}
      </Button>
    </Link>
  )
}

function SectionHeading({ label, collapsed }: Readonly<{ label: string; collapsed?: boolean }>) {
  return (
    <div className="my-4 border-gc-surface-hover border-t pt-4">
      {collapsed ? null : (
        <p className="mb-2 px-3 font-semibold text-gc-ink-soft text-xs uppercase tracking-wider">
          {label}
        </p>
      )}
    </div>
  )
}

export function CnetNav({
  role,
  collapsed,
  onNavigate,
}: Readonly<{
  role?: string
  collapsed?: boolean
  onNavigate?: () => void
}>) {
  const pathname = usePathname()
  const isSuper = role === "super"

  const topItems: Item[] = [
    { href: "/cnet/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/cnet/dashboard/infrastructure/proxmox", label: "Storage", icon: HardDrive },
    { href: "/cnet/dashboard/monitoring", label: "Monitoring", icon: Activity },
    { href: "/cnet/dashboard/media", label: "Media", icon: Film },
    { href: "/cnet/dashboard/utilities", label: "Utilities", icon: Wrench },
  ]

  const fileItems: Item[] = [
    { href: "/cnet/dashboard/files", label: "Files", icon: FolderOpen },
    { href: "/cnet/dashboard/starred", label: "Starred", icon: Star },
    { href: "/cnet/dashboard/colored", label: "Colored", icon: Palette },
    { href: "/cnet/dashboard/trash", label: "Trash", icon: Trash2 },
    ...(isSuper ? [{ href: "/cnet/dashboard/admin", label: "Admin", icon: Shield }] : []),
  ]

  const isActive = (item: Item) => {
    if (item.href === "/cnet/dashboard") return pathname === "/cnet/dashboard"
    return pathname.startsWith(item.href)
  }

  return (
    <nav className="space-y-2">
      {topItems.map((it) => (
        <NavLink
          key={it.href}
          {...it}
          active={isActive(it)}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
      ))}

      <SectionHeading label="Storage" collapsed={collapsed} />
      {fileItems.map((it) => (
        <NavLink
          key={it.href}
          {...it}
          active={isActive(it)}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
      ))}

      {isSuper ? (
        <>
          <SectionHeading label="Settings" collapsed={collapsed} />
          <NavLink
            href="/cnet/dashboard/settings/integrations"
            label="Integrations"
            icon={Settings}
            active={pathname.includes("/integrations")}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        </>
      ) : null}
    </nav>
  )
}
