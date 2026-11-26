"use client"

import { LogOut } from "lucide-react"
import { signOut } from "next-auth/react"

/** The last row of the dashboard's sidebar. */
export function SignOutButton() {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: "/" })}
      className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-gc-faint text-sm outline-none transition-colors duration-150 ease-snap hover:bg-gc-surface-hover hover:text-gc-ink focus-visible:bg-gc-surface-hover focus-visible:text-gc-ink"
    >
      <LogOut className="size-4" aria-hidden="true" />
      Sign out
    </button>
  )
}
