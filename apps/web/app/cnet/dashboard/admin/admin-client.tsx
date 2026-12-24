"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useState } from "react"
import {
  adminDeleteFile,
  adminListDir,
  adminSignOutEverywhere,
  adminUsers,
  vaultUrl,
} from "@/lib/vault-api"
import { Button } from "@/stories/button/button"
import { formatBytes } from "../_components/format"

export function AdminVault() {
  const [selected, setSelected] = useState<{ userId: string; email: string } | null>(null)
  const [directoryId, setDirectoryId] = useState<string | null>(null)
  const queryClient = useQueryClient()

  const usersQuery = useQuery({ queryKey: ["vault", "admin", "users"], queryFn: adminUsers })
  const browseQuery = useQuery({
    queryKey: ["vault", "admin", "dir", selected?.userId, directoryId],
    queryFn: () => adminListDir(selected?.userId ?? "", directoryId),
    enabled: selected !== null,
  })
  const deleteMutation = useMutation({
    mutationFn: (fileId: string) => adminDeleteFile(selected?.userId ?? "", fileId),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["vault", "admin", "dir", selected?.userId, directoryId],
      }),
  })

  const [signedOut, setSignedOut] = useState<string | null>(null)
  const signOutMutation = useMutation({
    mutationFn: (email: string) => adminSignOutEverywhere(email),
    onSuccess: (_result, email) => setSignedOut(email),
  })

  function openUser(userId: string, email: string) {
    setSelected({ userId, email })
    setDirectoryId(null)
  }

  return (
    <div className="w-full">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="font-bold text-2xl text-gc-ink md:text-3xl">Vault Admin</h1>
        <Link
          href="/cnet/dashboard/admin/invites"
          className="text-gc-ink-soft text-sm underline-offset-4 hover:text-gc-ink hover:underline"
        >
          Party invites →
        </Link>
      </div>

      {usersQuery.error ? (
        <div className="rounded-lg border border-accent-red-30 bg-accent-red-10 p-4 text-accent-red-70">
          {usersQuery.error instanceof Error ? usersQuery.error.message : "Failed to load users"}
        </div>
      ) : usersQuery.isLoading ? (
        <div className="py-12 text-center text-gc-faint">Loading…</div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-gc-surface-hover bg-gc-paper">
          <div className="hidden border-gc-surface-hover border-b bg-gc-surface px-4 py-2 font-semibold text-gc-faint text-xs uppercase tracking-wide md:flex">
            <span className="flex-1">User</span>
            <span className="w-24">Role</span>
            <span className="w-28 text-right">Usage</span>
            <span className="w-28 text-right">Quota</span>
            <span className="w-52" />
          </div>
          {usersQuery.data?.users.map((u) => (
            <div
              key={u.email}
              className="border-gc-surface-hover border-b px-4 py-3 last:border-b-0 md:flex md:items-center"
            >
              <div className="mb-3 flex items-start justify-between gap-3 md:mb-0 md:flex-1 md:items-center">
                <span className="min-w-0 flex-1 truncate text-gc-ink">{u.email}</span>
                <span className="shrink-0 text-gc-ink-soft text-sm md:hidden">{u.role}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm md:contents">
                <span className="hidden w-24 text-gc-ink-soft md:inline">{u.role}</span>
                <span className="text-gc-ink-soft md:w-28 md:text-right">
                  <span className="text-gc-faint text-xs uppercase tracking-wide md:hidden">
                    Usage
                  </span>
                  <span className="block md:inline">{formatBytes(u.usageBytes)}</span>
                </span>
                <span className="text-gc-ink-soft md:w-28 md:text-right">
                  <span className="text-gc-faint text-xs uppercase tracking-wide md:hidden">
                    Quota
                  </span>
                  <span className="block md:inline">{formatBytes(u.quotaBytes)}</span>
                </span>
                <span className="col-span-2 flex flex-wrap justify-end gap-2 md:col-auto md:w-52">
                  {u.userId ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={signOutMutation.isPending}
                        title="End every session of this account, on every device"
                        onClick={() => {
                          if (confirm(`Sign ${u.email} out on every device?`)) {
                            signOutMutation.mutate(u.email)
                          }
                        }}
                      >
                        {signedOut === u.email ? "Signed out" : "Sign out everywhere"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full sm:w-auto"
                        onClick={() => openUser(u.userId as string, u.email)}
                      >
                        Browse
                      </Button>
                    </>
                  ) : (
                    <span className="text-gc-faint text-xs">never signed in</span>
                  )}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {signOutMutation.error ? (
        <div className="mt-4 rounded-lg border border-accent-red-30 bg-accent-red-10 p-4 text-accent-red-70">
          {signOutMutation.error instanceof Error
            ? signOutMutation.error.message
            : "Could not sign out"}
        </div>
      ) : null}

      {selected ? (
        <div className="mt-8">
          <div className="mb-3 flex flex-wrap items-center gap-x-1 gap-y-1 text-sm">
            <span className="font-semibold text-gc-ink text-xl">{selected.email}</span>
            <span className="mx-2 text-gc-faint">—</span>
            {browseQuery.data?.breadcrumbs.map((b, i, all) => (
              <span key={b.directoryId ?? "root"} className="flex items-center gap-1">
                {i > 0 ? <span className="text-gc-faint">/</span> : null}
                {i === all.length - 1 ? (
                  <span className="text-gc-ink">{b.label}</span>
                ) : (
                  <button
                    type="button"
                    className="text-gc-ink-soft hover:text-gc-ink hover:underline"
                    onClick={() => setDirectoryId(b.directoryId)}
                  >
                    {b.label}
                  </button>
                )}
              </span>
            ))}
          </div>
          {browseQuery.isLoading ? (
            <div className="py-8 text-center text-gc-faint">Loading…</div>
          ) : browseQuery.error ? (
            <div className="rounded-lg border border-accent-red-30 bg-accent-red-10 p-4 text-accent-red-70">
              {browseQuery.error instanceof Error ? browseQuery.error.message : "Failed to load"}
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-gc-surface-hover bg-gc-paper">
              {browseQuery.data?.directories.map((d) => (
                <button
                  type="button"
                  key={d.id}
                  className="flex w-full items-center border-gc-surface-hover border-b px-4 py-2 text-left text-gc-ink last:border-b-0 hover:bg-gc-surface"
                  onClick={() => setDirectoryId(d.id)}
                >
                  📁 {d.name}
                </button>
              ))}
              {browseQuery.data?.files.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center gap-3 border-gc-surface-hover border-b px-4 py-2 last:border-b-0"
                >
                  <span className="flex-1 truncate text-gc-ink">{f.filename}</span>
                  <span className="shrink-0 text-gc-ink-soft text-sm">{formatBytes(f.size)}</span>
                  <Button asChild variant="outline" size="sm">
                    <a href={vaultUrl(f.previewUrl)} target="_blank" rel="noreferrer">
                      Open
                    </a>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <a href={vaultUrl(f.downloadUrl)} download={f.filename}>
                      Download
                    </a>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={deleteMutation.isPending}
                    onClick={() => {
                      if (confirm(`Delete "${f.filename}" from ${selected.email}'s vault?`)) {
                        deleteMutation.mutate(f.id)
                      }
                    }}
                  >
                    Delete
                  </Button>
                </div>
              ))}
              {(browseQuery.data?.directories.length ?? 0) === 0 &&
              (browseQuery.data?.files.length ?? 0) === 0 ? (
                <div className="py-8 text-center text-gc-faint">Empty</div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
