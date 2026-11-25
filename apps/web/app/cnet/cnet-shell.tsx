"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Menu, X } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { SignOutButton } from "@/components/SignOutButton"
import { MediaDownloadsWatcher } from "@/components/transfers/media-downloads-watcher"
import { TransferStatus } from "@/components/transfers/transfer-status"
import { caption, SNAP } from "./dashboard/_components/dash-page"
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
      <Link
        href="/"
        className="mx-3 mt-5 mb-3 flex shrink-0 flex-col rounded-lg px-3 py-2 outline-none transition-colors duration-150 ease-snap hover:bg-gc-surface-hover focus-visible:bg-gc-surface-hover"
      >
        <span className={caption}>Homelab</span>
        <span className="mt-1.5 font-semibold text-2xl leading-none tracking-tight">C-Net</span>
      </Link>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <CnetNav role={role} onNavigate={closeMenu} />
      </div>
      <QuotaBar />
      <div className="px-3 pb-4">
        <SignOutButton />
      </div>
    </>
  )

  return (
    <div className="min-h-screen bg-gc-page font-satoshi text-gc-ink">
      <header className="sticky top-0 z-40 flex items-center justify-between border-gc-surface-hover border-b bg-gc-page px-4 py-3 md:hidden">
        <span className="font-bold text-xl tracking-tight">C-Net</span>
        <button
          type="button"
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className="rounded-full p-2 outline-none transition-colors duration-150 ease-snap hover:bg-gc-surface focus-visible:bg-gc-surface"
        >
          {menuOpen ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </header>

      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.button
              type="button"
              aria-label="Close navigation menu"
              className="fixed inset-0 z-40 bg-gc-ink/40 md:hidden"
              onClick={closeMenu}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15, ease: SNAP }}
            />
            <motion.aside
              className="fixed inset-y-0 left-0 z-50 flex w-64 max-w-[85vw] flex-col bg-gc-surface md:hidden"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.3, ease: SNAP }}
            >
              {sidebar}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="md:grid md:grid-cols-[232px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-screen flex-col bg-gc-surface md:flex">
          {sidebar}
        </aside>
        <main className="min-w-0">{children}</main>
      </div>

      <TransferStatus />
      <MediaDownloadsWatcher />
    </div>
  )
}
