"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { File as FileIcon, RotateCcw, Trash2 } from "lucide-react"
import { getTrash, purgeFile, restoreFile } from "@/lib/vault-api"
import { Button } from "@/stories/button/button"
import { Boxes, DashPage, Empty, ErrorNote, Loading } from "../_components/dash-page"
import { formatBytes } from "../_components/format"

export default function TrashPage() {
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ["vault", "trash"], queryFn: getTrash })
  const onSuccess = () => qc.invalidateQueries({ queryKey: ["vault"] })
  const restore = useMutation({ mutationFn: restoreFile, onSuccess })
  const purge = useMutation({ mutationFn: purgeFile, onSuccess })

  const files = data?.files ?? []

  return (
    <DashPage title="Trash" note="Storage" flush>
      <p className="px-8 pb-6 text-gc-faint text-sm">
        Deleted files are kept here until purged. Restoring returns them to their original folder.
      </p>
      {error ? (
        <div className="px-8 pb-6">
          <ErrorNote>{error instanceof Error ? error.message : "Something went wrong"}</ErrorNote>
        </div>
      ) : isLoading ? (
        <Loading />
      ) : files.length === 0 ? (
        <Empty>Trash is empty</Empty>
      ) : (
        <Boxes className="grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
          {files.map((f) => (
            <div key={f.id} className="flex items-center gap-3 rounded-lg bg-gc-surface px-5 py-4">
              <FileIcon className="size-5 shrink-0 text-gc-faint" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-gc-ink text-sm" title={f.filename}>
                  {f.filename}
                </div>
                <div className="font-mono text-gc-faint text-xs tabular-nums">
                  {formatBytes(f.size)}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => restore.mutate(f.id)}
                title="Restore"
              >
                <RotateCcw className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => purge.mutate(f.id)}
                title="Delete forever"
              >
                <Trash2 className="size-4 text-accent-red-70" />
              </Button>
            </div>
          ))}
        </Boxes>
      )}
    </DashPage>
  )
}
