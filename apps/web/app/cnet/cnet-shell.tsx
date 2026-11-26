"use client"

import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, Menu, X } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { SignOutButton } from "@/components/SignOutButton"
import { MediaDownloadsWatcher } from "@/components/transfers/media-downloads-watcher"
import { TransferStatus } from "@/components/transfers/transfer-status"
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
      <h2 className="mb-6 font-bold text-2xl text-neutral-100">C-Net</h2>
      <CnetNav role={role} onNavigate={closeMenu} />
      <div className="mt-auto">
        <QuotaBar />
      </div>
      <QuotaBar />
      <div className="flex flex-col gap-0.5 px-3 pb-4">
        <Link
          href="/"
          onClick={closeMenu}
          className="group/back flex h-10 w-full items-center gap-3 rounded-lg px-3 text-gc-faint text-sm outline-none transition-colors duration-150 ease-snap hover:bg-gc-surface-hover hover:text-gc-ink focus-visible:bg-gc-surface-hover focus-visible:text-gc-ink"
        >
          <ArrowLeft
            className="size-4 transition-transform duration-150 ease-snap group-hover/back:-translate-x-0.5"
            aria-hidden="true"
          />
          Back to martin.cam
        </Link>
        <SignOutButton />
      </div>
    </>
  )

  return (
    <div className="flex min-h-screen flex-col bg-[#faf6f1] font-satoshi md:h-screen md:overflow-hidden">
      <header className="sticky top-0 z-40 flex items-center justify-between border-neutral-30 border-b bg-white px-4 py-3 md:hidden">
        <h2 className="font-bold text-xl text-neutral-100">C-Net</h2>
        <button
          type="button"
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className="rounded-md p-2 text-neutral-100 hover:bg-neutral-10"
        >
          {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </header>

      {menuOpen ? (
        <>
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 z-40 bg-black/40 md:hidden"
            onClick={closeMenu}
          />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-64 max-w-[85vw] flex-col overflow-y-auto border-neutral-30 border-r bg-white p-4 md:hidden">
            {sidebar}
          </aside>
        </>
      ) : null}

      {/* On the desk the shell is exactly one viewport tall: the sidebar never moves and only
          the main pane scrolls. Phones keep the plain page scroll under the sticky header. */}
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 flex-col overflow-y-auto border-neutral-30 border-r bg-white p-4 md:flex">
          {sidebar}
        </aside>
        <main className="min-w-0 flex-1 p-4 md:overflow-y-auto md:p-8">{children}</main>
      </div>

      <TransferStatus />
      <MediaDownloadsWatcher />
    </div>
  )
}
