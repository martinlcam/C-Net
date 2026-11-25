"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Folder } from "lucide-react"
import { useState } from "react"
import { adminDeleteFile, adminListDir, adminUsers, vaultUrl } from "@/lib/vault-api"
import { Button } from "@/stories/button/button"
import { DashPage, Empty, ErrorNote, Loading } from "../_components/dash-page"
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

  function openUser(userId: string, email: string) {
    setSelected({ userId, email })
    setDirectoryId(null)
  }

  return (
    <DashPage title="Vault admin" note="Storage / everyone's files" flush>
      {usersQuery.error ? (
        <div className="px-8 pb-6">
          <ErrorNote>
            {usersQuery.error instanceof Error ? usersQuery.error.message : "Failed to load users"}
          </ErrorNote>
        </div>
      ) : usersQuery.isLoading ? (
        <Loading label="Loading users" />
      ) : (
        <div className="mx-8 mb-6 overflow-hidden rounded-lg bg-gc-surface">
          <div className="hidden border-gc-surface-hover border-b px-6 py-3 text-gc-faint text-xs md:flex">
            <span className="flex-1">User</span>
            <span className="w-24">Role</span>
            <span className="w-28 text-right">Usage</span>
            <span className="w-28 text-right">Quota</span>
            <span className="w-24" />
          </div>
          {usersQuery.data?.users.map((u) => (
            <div
              key={u.email}
              className="border-gc-surface-hover border-b px-6 py-3 transition-colors duration-150 ease-snap last:border-b-0 hover:bg-gc-surface-hover md:flex md:items-center"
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
                <span className="col-span-2 md:col-auto md:w-24 md:text-right">
                  {u.userId ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full sm:w-auto"
                      onClick={() => openUser(u.userId as string, u.email)}
                    >
                      Browse
                    </Button>
                  ) : (
                    <span className="text-gc-faint text-xs">never signed in</span>
                  )}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {selected ? (
        <section>
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1 px-8 pb-4 text-sm">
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
            <Loading />
          ) : browseQuery.error ? (
            <div className="px-8 pb-6">
              <ErrorNote>
                {browseQuery.error instanceof Error ? browseQuery.error.message : "Failed to load"}
              </ErrorNote>
            </div>
          ) : (
            <div className="mx-8 mb-6 overflow-hidden rounded-lg bg-gc-surface">
              {browseQuery.data?.directories.map((d) => (
                <button
                  type="button"
                  key={d.id}
                  className="flex w-full items-center gap-3 border-gc-surface-hover border-b px-6 py-2.5 text-left text-gc-ink outline-none transition-colors duration-150 ease-snap last:border-b-0 hover:bg-gc-surface-hover focus-visible:bg-gc-surface-hover"
                  onClick={() => setDirectoryId(d.id)}
                >
                  <Folder className="size-4 text-gc-faint" aria-hidden="true" />
                  {d.name}
                </button>
              ))}
              {browseQuery.data?.files.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center gap-3 border-gc-surface-hover border-b px-6 py-2.5 last:border-b-0"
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
                <Empty>Empty</Empty>
              ) : null}
            </div>
          )}
        </section>
      ) : null}
    </DashPage>
  )
}
