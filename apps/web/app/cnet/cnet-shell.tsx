"use client"

import { ArrowLeft, Menu, X } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { SignOutButton } from "@/components/SignOutButton"
import { MediaDownloadsWatcher } from "@/components/transfers/media-downloads-watcher"
import { TransferStatus } from "@/components/transfers/transfer-status"
import { Button } from "@/stories/button/button"
import { CnetNav } from "./nav"
import { QuotaBar } from "./quota-bar"

export function CnetShell({ role, children }: { role?: string; children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false)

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

  const sidebar = (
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
            {sidebar}
          </aside>
        </>
      ) : null}

      {/* On the desk the shell is exactly one viewport tall: the sidebar never moves and only
          the main pane scrolls. Phones keep the plain page scroll under the sticky header. */}
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 flex-col overflow-y-auto border-gc-surface-hover border-r bg-gc-paper p-4 md:flex">
          {sidebar}
        </aside>
        <main className="min-w-0 flex-1 p-4 md:overflow-y-auto md:p-8">{children}</main>
      </div>

      <TransferStatus />
      <MediaDownloadsWatcher />
    </div>
  )
}
