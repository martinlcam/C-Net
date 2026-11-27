"use client"

import { ArrowLeft, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { SignOutButton } from "@/components/SignOutButton"
import { MediaDownloadsWatcher } from "@/components/transfers/media-downloads-watcher"
import { TransferStatus } from "@/components/transfers/transfer-status"
import { Button } from "@/stories/button/button"
import { CnetNav } from "./nav"
import { QuotaBar } from "./quota-bar"

function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    const stored = localStorage.getItem("cnet-sidebar-collapsed")
    if (stored === "true") setCollapsed(true)
  }, [])

  const toggle = () => {
    setCollapsed((prev) => {
      const next = !prev
      localStorage.setItem("cnet-sidebar-collapsed", String(next))
      return next
    })
  }

  return [collapsed, toggle] as const
}

export function CnetShell({ role, children }: { role?: string; children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [collapsed, toggleCollapsed] = useSidebarCollapsed()

  useEffect(() => {
    if (!menuOpen) return
    document.body.style.overflow = "hidden"
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false)
    }
    document.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = ""
      document.removeEventListener("keydown", onKey)
    }
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)

  const mobileSidebar = (
    <>
      <h2 className="mb-6 font-bold text-2xl text-gc-ink">C-Net</h2>
      <CnetNav role={role} onNavigate={closeMenu} />
      <div className="mt-auto">
        <QuotaBar />
      </div>
      <div className="space-y-2 border-gc-surface-hover border-t pt-4">
        <Button asChild variant="ghost" className="w-full justify-start gap-2">
          <Link href="/" onClick={closeMenu}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to martin.cam
          </Link>
        </Button>
        <SignOutButton />
      </div>
    </>
  )

  const desktopSidebar = (
    <>
      <div className={`mb-6 flex items-center ${collapsed ? "justify-center" : "justify-between"}`}>
        {collapsed ? null : <h2 className="font-bold text-2xl text-gc-ink">C-Net</h2>}
        <button
          type="button"
          onClick={toggleCollapsed}
          className="rounded-lg p-1.5 text-gc-faint transition-colors duration-150 ease-snap hover:bg-gc-surface hover:text-gc-ink"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>
      <CnetNav role={role} collapsed={collapsed} />
      <div className="mt-auto">{collapsed ? null : <QuotaBar />}</div>
      <div className="space-y-2 border-gc-surface-hover border-t pt-4">
        <Button
          asChild
          variant="ghost"
          className={`w-full gap-2 ${collapsed ? "justify-center px-0" : "justify-start"}`}
        >
          <Link href="/" title={collapsed ? "Back to martin.cam" : undefined}>
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            {collapsed ? null : "Back to martin.cam"}
          </Link>
        </Button>
        <SignOutButton collapsed={collapsed} />
      </div>
    </>
  )

  return (
    <div className="flex min-h-screen flex-col bg-gc-page font-satoshi md:h-screen md:overflow-hidden">
      <header className="sticky top-0 z-40 flex items-center justify-between border-gc-surface-hover border-b bg-gc-paper px-4 py-3 md:hidden">
        <h2 className="font-bold text-xl text-gc-ink">C-Net</h2>
        <button
          type="button"
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className="rounded-lg p-2 text-gc-ink hover:bg-gc-surface"
        >
          {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </header>

      {menuOpen ? (
        <>
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 z-40 bg-gc-ink/40 md:hidden"
            onClick={closeMenu}
          />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-64 max-w-[85vw] flex-col overflow-y-auto border-gc-surface-hover border-r bg-gc-paper p-4 md:hidden">
            {mobileSidebar}
          </aside>
        </>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <aside
          className={`hidden shrink-0 flex-col overflow-y-auto border-gc-surface-hover border-r bg-gc-paper p-4 transition-[width] duration-200 ease-snap md:flex ${collapsed ? "w-16" : "w-64"}`}
        >
          {desktopSidebar}
        </aside>
        <main className="min-w-0 flex-1 p-4 md:overflow-y-auto md:p-8">{children}</main>
      </div>

      <TransferStatus />
      <MediaDownloadsWatcher />
    </div>
  )
}
