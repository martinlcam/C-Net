"use client"

import { createContext, type ReactNode, useContext } from "react"

// The signed-in user's role, read once on the server in the C-Net layout. Pages use it to
// hide controls the API would refuse anyway; the API stays the real gate.
const RoleContext = createContext<string | undefined>(undefined)

export function RoleProvider({
  role,
  children,
}: Readonly<{ role: string | undefined; children: ReactNode }>) {
  return <RoleContext.Provider value={role}>{children}</RoleContext.Provider>
}

/** True for the owner (the "super" role), who alone may act on the server. */
export function useIsOwner(): boolean {
  return useContext(RoleContext) === "super"
}

/** Renders its children for the owner only. */
export function OwnerOnly({ children }: Readonly<{ children: ReactNode }>) {
  return useIsOwner() ? children : null
}
