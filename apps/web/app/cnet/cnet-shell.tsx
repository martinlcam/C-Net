"use client"

import { ArrowLeft, ChevronsLeft, ChevronsRight, Menu, X } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { SignOutButton } from "@/components/SignOutButton"
import { MediaDownloadsWatcher } from "@/components/transfers/media-downloads-watcher"
import { TransferStatus } from "@/components/transfers/transfer-status"
import { Button } from "@/stories/button/button"
import { CnetNav } from "./nav"
import { QuotaBar } from "./quota-bar"

type Props = {
  role?: string
  /** The desktop sidebar's state from the last visit, read from its cookie. */
  defaultCollapsed: boolean
  children: React.ReactNode
}

export function CnetShell({ role, defaultCollapsed, children }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(defaultCollapsed)
  // The shortcut as this machine spells it; only known in the browser.
  const [shortcut, setShortcut] = useState("Ctrl B")
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.userAgent)) setShortcut("⌘B")
  }, [])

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

  const toggleCollapsed = () => {
    // biome-ignore lint/suspicious/noDocumentCookie: the layout reads this on the server; the Cookie Store API is not in every browser yet
    document.cookie = `cnet-sidebar=${collapsed ? "open" : "collapsed"}; path=/cnet; max-age=31536000; samesite=lax`
    setCollapsed(!collapsed)
  }

  // Ctrl+B (Cmd+B on a Mac): the rail on a desktop, the drawer on a phone.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "b" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      e.preventDefault()
      if (window.matchMedia("(min-width: 768px)").matches) toggleCollapsed()
      else setMenuOpen((open) => !open)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  })

  // The phone drawer is always full width; only the desktop rail can go narrow.
  const sidebar = (narrow: boolean, heading: React.ReactNode) => (
    <>
      {heading}
      <CnetNav role={role} collapsed={narrow} onNavigate={closeMenu} />
      <div className="mt-auto">{narrow ? null : <QuotaBar />}</div>
      <div className="space-y-2 border-gc-surface-hover border-t pt-4">
        <Button
          asChild
          variant="ghost"
          className={`w-full gap-2 ${narrow ? "justify-center px-0" : "justify-start"}`}
        >
          <Link href="/" onClick={closeMenu} title={narrow ? "Back to martin.cam" : undefined}>
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className={narrow ? "sr-only" : undefined}>Back to martin.cam</span>
          </Link>
        </Button>
        <SignOutButton collapsed={narrow} />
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
            {sidebar(false, <h2 className="mb-6 font-bold text-2xl text-gc-ink">C-Net</h2>)}
          </aside>
        </>
      ) : null}

      {/* On the desk the shell is exactly one viewport tall: the sidebar never moves and only
          the main pane scrolls. Phones keep the plain page scroll under the sticky header. */}
      <div className="flex min-h-0 flex-1">
        <aside
          className={`hidden shrink-0 flex-col overflow-y-auto border-gc-surface-hover border-r bg-gc-paper p-4 transition-[width] duration-200 ease-snap md:flex ${
            collapsed ? "w-[4.5rem]" : "w-64"
          }`}
        >
          {sidebar(
            collapsed,
            <div
              className={`mb-6 flex items-center ${collapsed ? "justify-center" : "justify-between"}`}
            >
              {collapsed ? null : <h2 className="font-bold text-2xl text-gc-ink">C-Net</h2>}
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!collapsed}
                aria-keyshortcuts="Control+B Meta+B"
                title={`${collapsed ? "Expand" : "Collapse"} sidebar (${shortcut})`}
                className="flex items-center gap-1.5 rounded-lg p-2 text-gc-faint transition-colors duration-150 ease-snap hover:bg-gc-surface hover:text-gc-ink"
              >
                {collapsed ? null : (
                  <kbd className="rounded-md bg-gc-surface px-1.5 py-0.5 font-mono text-[10px] leading-none">
                    {shortcut}
                  </kbd>
                )}
                {collapsed ? (
                  <ChevronsRight className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          )}
        </aside>
        <main className="min-w-0 flex-1 p-4 md:overflow-y-auto md:p-8">{children}</main>
      </div>

      <TransferStatus />
      <MediaDownloadsWatcher />
    </div>
  )
}
