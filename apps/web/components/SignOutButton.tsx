"use client"

import { LogOut } from "lucide-react"
import { signOut } from "next-auth/react"

/** The last row of the dashboard's sidebar. */
export function SignOutButton({ collapsed }: Readonly<{ collapsed?: boolean }>) {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: "/" })}
      title={collapsed ? "Sign out" : undefined}
      aria-label="Sign out"
      className={`flex h-10 w-full items-center rounded-lg text-gc-faint text-sm outline-none transition-colors duration-150 ease-snap hover:bg-gc-surface-hover hover:text-gc-ink focus-visible:bg-gc-surface-hover focus-visible:text-gc-ink ${collapsed ? "justify-center px-0" : "gap-3 px-3"}`}
    >
      <LogOut className="size-4 shrink-0" aria-hidden="true" />
      {collapsed ? null : "Sign out"}
    </button>
  )
}
