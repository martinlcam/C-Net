"use client"

import { Folder, Star } from "lucide-react"
import { useState } from "react"
import type { VaultDir, VaultFile } from "@/lib/vault-api"
import { Button } from "@/stories/button/button"
import type { FileActions, FolderActions, RenameTarget } from "./file-actions"
import { FileItemMenu, FolderItemMenu } from "./file-item-menu"
import { FilePreviewModal } from "./file-preview-modal"
import { FileThumb } from "./file-thumb"
import { colorHex, formatBytes } from "./format"
import { InlineNameEdit } from "./inline-name-edit"
import type { FileViewMode } from "./view-mode-toggle"

export type { FileActions, FolderActions } from "./file-actions"

function StarButton({ file, onStar }: { file: VaultFile; onStar: (f: VaultFile) => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-8 w-8 shrink-0"
      onClick={() => onStar(file)}
      title="Star"
    >
      <Star
        className={`h-4 w-4 ${file.starred ? "fill-yellow-400 text-yellow-400" : "text-gc-faint"}`}
      />
    </Button>
  )
}

function FolderGridCard({
  dir,
  actions,
  renaming,
  onStartRename,
  onCancelRename,
}: {
  dir: VaultDir
  actions: FolderActions
  renaming: boolean
  onStartRename: () => void
  onCancelRename: () => void
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-gc-surface-hover bg-gc-paper px-4 py-3 transition-[border-color,transform] duration-150 ease-snap hover:-translate-y-0.5 hover:border-gc-surface-hover">
      <Folder className="h-6 w-6 shrink-0 text-gc-ink-soft" />
      {renaming ? (
        <InlineNameEdit
          initial={dir.name}
          onSubmit={(name) => {
            actions.onRename(dir, name)
            onCancelRename()
          }}
          onCancel={onCancelRename}
        />
      ) : (
        <button
          type="button"
          onDoubleClick={() => actions.onOpen(dir)}
          onClick={() => actions.onOpen(dir)}
          className="min-w-0 flex-1 truncate text-left font-medium text-gc-ink text-sm"
        >
          {dir.name}
        </button>
      )}
      <FolderItemMenu dir={dir} actions={actions} onStartRename={onStartRename} />
    </div>
  )
}

function FolderListRow({
  dir,
  actions,
  renaming,
  onStartRename,
  onCancelRename,
}: {
  dir: VaultDir
  actions: FolderActions
  renaming: boolean
  onStartRename: () => void
  onCancelRename: () => void
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5 transition-colors duration-150 ease-snap hover:bg-gc-surface-hover">
      <Folder className="h-5 w-5 shrink-0 text-gc-ink-soft" />
      {renaming ? (
        <InlineNameEdit
          initial={dir.name}
          onSubmit={(name) => {
            actions.onRename(dir, name)
            onCancelRename()
          }}
          onCancel={onCancelRename}
          className="flex-1"
        />
      ) : (
        <button
          type="button"
          onClick={() => actions.onOpen(dir)}
          className="min-w-0 flex-1 truncate text-left font-medium text-gc-ink text-sm"
        >
          {dir.name}
        </button>
      )}
      <FolderItemMenu dir={dir} actions={actions} onStartRename={onStartRename} />
    </div>
  )
}

function FileGridCard({
  file,
  actions,
  renaming,
  onStartRename,
  onCancelRename,
  onOpen,
}: {
  file: VaultFile
  actions: FileActions
  renaming: boolean
  onStartRename: () => void
  onCancelRename: () => void
  onOpen: () => void
}) {
  const stripe = colorHex(file.color)

  return (
    <div className="relative overflow-hidden rounded-lg border border-gc-surface-hover bg-gc-paper transition-[border-color,transform] duration-150 ease-snap hover:-translate-y-0.5 hover:border-gc-surface-hover">
      {stripe ? <div className="h-1 w-full" style={{ backgroundColor: stripe }} /> : null}
      <div className="flex items-center gap-2 px-3 py-2">
        {renaming ? (
          <InlineNameEdit
            initial={file.filename}
            onSubmit={(name) => {
              actions.onRename(file, name)
              onCancelRename()
            }}
            onCancel={onCancelRename}
          />
        ) : (
          <button
            type="button"
            onClick={onOpen}
            className="min-w-0 flex-1 truncate text-left font-medium text-gc-ink text-sm hover:underline"
            title={file.filename}
          >
            {file.filename}
          </button>
        )}
        <StarButton file={file} onStar={actions.onStar} />
        <FileItemMenu file={file} actions={actions} onStartRename={onStartRename} />
      </div>

      <button
        type="button"
        onClick={onOpen}
        className="block aspect-[4/3] w-full cursor-pointer border-gc-surface-hover border-t bg-gc-surface"
        title={`Preview ${file.filename}`}
      >
        <FileThumb file={file} />
      </button>
      <div className="px-3 py-1.5 text-gc-faint text-xs">{formatBytes(file.size)}</div>
    </div>
  )
}

function FileListRow({
  file,
  actions,
  renaming,
  onStartRename,
  onCancelRename,
  onOpen,
}: {
  file: VaultFile
  actions: FileActions
  renaming: boolean
  onStartRename: () => void
  onCancelRename: () => void
  onOpen: () => void
}) {
  const stripe = colorHex(file.color)

  return (
    <div
      className="flex items-center gap-3 px-4 py-2.5 transition-colors duration-150 ease-snap hover:bg-gc-surface-hover"
      style={stripe ? { boxShadow: `inset 3px 0 0 0 ${stripe}` } : undefined}
    >
      <button
        type="button"
        onClick={onOpen}
        className="h-10 w-10 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-gc-surface-hover bg-gc-surface"
        title={`Preview ${file.filename}`}
      >
        <FileThumb file={file} />
      </button>
      <div className="min-w-0 flex-1">
        {renaming ? (
          <InlineNameEdit
            initial={file.filename}
            onSubmit={(name) => {
              actions.onRename(file, name)
              onCancelRename()
            }}
            onCancel={onCancelRename}
            className="w-full"
          />
        ) : (
          <>
            <button
              type="button"
              onClick={onOpen}
              className="block max-w-full truncate text-left font-medium text-gc-ink text-sm hover:underline"
              title={file.filename}
            >
              {file.filename}
            </button>
            <div className="text-gc-faint text-xs">{formatBytes(file.size)}</div>
          </>
        )}
      </div>
      <StarButton file={file} onStar={actions.onStar} />
      <FileItemMenu file={file} actions={actions} onStartRename={onStartRename} />
    </div>
  )
}

export function FileGrid({
  directories = [],
  files,
  fileActions,
  folderActions,
  empty,
  viewMode = "grid",
}: {
  directories?: VaultDir[]
  files: VaultFile[]
  fileActions: FileActions
  folderActions?: FolderActions
  empty?: string
  viewMode?: FileViewMode
}) {
  const [renameTarget, setRenameTarget] = useState<RenameTarget>(null)
  const [previewFile, setPreviewFile] = useState<VaultFile | null>(null)

  if (directories.length === 0 && files.length === 0) {
    return (
      <div className="py-16 text-center text-gc-faint text-sm">{empty ?? "Nothing here yet"}</div>
    )
  }

  const isList = viewMode === "list"
  const cancelRename = () => setRenameTarget(null)

  return (
    <div className="space-y-6">
      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
      {directories.length > 0 && folderActions ? (
        <div>
          <p className="mb-3 text-gc-faint text-sm">Folders</p>
          {isList ? (
            <div className="divide-y divide-gc-surface-hover overflow-hidden rounded-lg bg-gc-surface">
              {directories.map((d) => (
                <FolderListRow
                  key={d.id}
                  dir={d}
                  actions={folderActions}
                  renaming={renameTarget?.kind === "folder" && renameTarget.id === d.id}
                  onStartRename={() => {
                    requestAnimationFrame(() => setRenameTarget({ kind: "folder", id: d.id }))
                  }}
                  onCancelRename={cancelRename}
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
              {directories.map((d) => (
                <FolderGridCard
                  key={d.id}
                  dir={d}
                  actions={folderActions}
                  renaming={renameTarget?.kind === "folder" && renameTarget.id === d.id}
                  onStartRename={() => {
                    requestAnimationFrame(() => setRenameTarget({ kind: "folder", id: d.id }))
                  }}
                  onCancelRename={cancelRename}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}
      {files.length > 0 ? (
        <div>
          {directories.length > 0 && folderActions ? (
            <p className="mb-3 text-gc-faint text-sm">Files</p>
          ) : null}
          {isList ? (
            <div className="divide-y divide-gc-surface-hover overflow-hidden rounded-lg bg-gc-surface">
              {files.map((f) => (
                <FileListRow
                  key={f.id}
                  file={f}
                  actions={fileActions}
                  renaming={renameTarget?.kind === "file" && renameTarget.id === f.id}
                  onStartRename={() => {
                    requestAnimationFrame(() => setRenameTarget({ kind: "file", id: f.id }))
                  }}
                  onCancelRename={cancelRename}
                  onOpen={() => setPreviewFile(f)}
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
              {files.map((f) => (
                <FileGridCard
                  key={f.id}
                  file={f}
                  actions={fileActions}
                  renaming={renameTarget?.kind === "file" && renameTarget.id === f.id}
                  onStartRename={() => {
                    requestAnimationFrame(() => setRenameTarget({ kind: "file", id: f.id }))
                  }}
                  onCancelRename={cancelRename}
                  onOpen={() => setPreviewFile(f)}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
