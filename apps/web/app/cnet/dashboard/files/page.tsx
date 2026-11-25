"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronRight, FileUp, FolderPlus, FolderUp, Upload } from "lucide-react"
import { type RefObject, useId, useRef, useState } from "react"
import { type TransferItem, useTransferStore } from "@/lib/stores/transfers"
import {
  createDir,
  deleteDir,
  deleteFile,
  listDir,
  renameDir,
  renameFile,
  search as searchApi,
  setFileColor,
  starFile,
  unstarFile,
  uploadFile,
  uploadFolder,
  type VaultDir,
  type VaultFile,
} from "@/lib/vault-api"
import { Button } from "@/stories/button/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/stories/dropdown-menu/dropdown-menu"
import { DashPage, ErrorNote, Loading, SearchStrip } from "../_components/dash-page"
import { FileGrid } from "../_components/file-grid"
import { TextDialog, type TextPrompt } from "../_components/text-dialog"
import { useFileViewMode } from "../_components/use-file-view-mode"
import { ViewModeToggle } from "../_components/view-mode-toggle"

export default function FilesPage() {
  const qc = useQueryClient()
  const [viewMode, setViewMode] = useFileViewMode()
  const [dirId, setDirId] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [prompt, setPrompt] = useState<TextPrompt | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)
  const [uploadMenuOpen, setUploadMenuOpen] = useState(false)
  const searchId = useId()

  const searching = query.trim().length > 0

  const listing = useQuery({
    queryKey: ["vault", "dir", dirId],
    queryFn: () => listDir(dirId),
    enabled: !searching,
  })
  const searchResults = useQuery({
    queryKey: ["vault", "search", query.trim()],
    queryFn: () => searchApi(query.trim()),
    enabled: searching,
  })

  const invalidate = () => qc.invalidateQueries({ queryKey: ["vault"] })
  const onSuccess = invalidate

  const createFolder = useMutation({
    mutationFn: (name: string) => createDir(dirId, name),
    onSuccess,
  })
  const renameFolder = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => renameDir(id, name),
    onSuccess,
  })
  const removeFolder = useMutation({ mutationFn: deleteDir, onSuccess })
  const renameF = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => renameFile(id, name),
    onSuccess,
  })
  const removeF = useMutation({ mutationFn: deleteFile, onSuccess })
  const star = useMutation({ mutationFn: starFile, onSuccess })
  const unstar = useMutation({ mutationFn: unstarFile, onSuccess })
  const color = useMutation({
    mutationFn: ({ id, c }: { id: string; c: string | null }) => setFileColor(id, c),
    onSuccess,
  })

  async function handleFiles(files: FileList | null) {
    if (!files) return
    const transfers = useTransferStore.getState()
    for (const file of Array.from(files)) {
      const id = `upload:${file.name}-${file.size}-${Date.now()}`
      transfers.upsert({ id, label: file.name, kind: "upload", progress: 0, status: "active" })
      try {
        await uploadFile(file, dirId, (frac) =>
          useTransferStore.getState().update(id, { progress: Math.round(frac * 100) })
        )
        useTransferStore.getState().update(id, { progress: 100, status: "completed" })
      } catch (err) {
        useTransferStore.getState().update(id, {
          status: "error",
          error: err instanceof Error ? err.message : "Upload failed",
        })
      } finally {
        invalidate()
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  async function handleFolder(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return
    const files = Array.from(fileList)
    const transfers = useTransferStore.getState()
    const ids = new WeakMap<File, string>()
    const stamp = Date.now()
    files.forEach((file, i) => {
      const id = `upload:${file.webkitRelativePath || file.name}-${file.size}-${stamp}-${i}`
      ids.set(file, id)
      const label = file.webkitRelativePath || file.name
      transfers.upsert({ id, label, kind: "upload", progress: 0, status: "active" })
    })
    const patch = (file: File, p: Partial<TransferItem>) => {
      const id = ids.get(file)
      if (id) useTransferStore.getState().update(id, p)
    }
    try {
      await uploadFolder(files, dirId, {
        onProgress: (file, frac) => patch(file, { progress: Math.round(frac * 100) }),
        onDone: (file) => patch(file, { progress: 100, status: "completed" }),
        onError: (file, err) =>
          patch(file, {
            status: "error",
            error: err instanceof Error ? err.message : "Upload failed",
          }),
      })
    } finally {
      invalidate()
      if (folderInputRef.current) folderInputRef.current.value = ""
    }
  }

  // Open the picker synchronously inside the select handler, while the tap's user
  // activation is still live, and only then close the menu ourselves. Letting Radix
  // close it first unmounts the menu before a <label>'s default action runs; Chrome
  // still resolves a detached label's control, WebKit doesn't, so on iOS the label
  // approach opened nothing.
  const openPicker = (input: RefObject<HTMLInputElement | null>) => (event: Event) => {
    event.preventDefault()
    input.current?.click()
    setUploadMenuOpen(false)
  }

  const data = listing.data
  const error = listing.error ?? searchResults.error
  const loading = searching ? searchResults.isLoading : listing.isLoading
  const files: VaultFile[] = searching ? (searchResults.data?.files ?? []) : (data?.files ?? [])
  const directories: VaultDir[] = searching ? [] : (data?.directories ?? [])

  const fileActions = {
    onStar: (f: VaultFile) => (f.starred ? unstar.mutate(f.id) : star.mutate(f.id)),
    onRename: (f: VaultFile, name: string) => renameF.mutate({ id: f.id, name }),
    onDelete: (f: VaultFile) => removeF.mutate(f.id),
    onColor: (f: VaultFile, c: string | null) => color.mutate({ id: f.id, c }),
  }
  const folderActions = {
    onOpen: (d: VaultDir) => setDirId(d.id),
    onRename: (d: VaultDir, name: string) => renameFolder.mutate({ id: d.id, name }),
    onDelete: (d: VaultDir) => removeFolder.mutate(d.id),
  }

  return (
    <DashPage
      title="Files"
      note="Storage"
      flush
      actions={
        <>
          <Button
            variant="outline"
            onClick={() =>
              setPrompt({
                title: "New folder",
                initial: "",
                onSubmit: (name) => name.trim() && createFolder.mutate(name.trim()),
              })
            }
          >
            <FolderPlus className="size-4" />
            New folder
          </Button>
          {/* One Upload button, two pickers: a native file dialog can select either
              loose files or a directory, never both, so the choice lives in the menu. */}
          <DropdownMenu open={uploadMenuOpen} onOpenChange={setUploadMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button>
                <Upload className="size-4" />
                Upload
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onSelect={openPicker(fileInputRef)}>
                <FileUp className="mr-2 h-4 w-4" />
                Files…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={openPicker(folderInputRef)}>
                <FolderUp className="mr-2 h-4 w-4" />
                Folder…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {/* No `accept` on purpose: the vault stores anything, archives (.zip/.rar)
              included, so narrowing the picker would only hide valid files. */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            // Non-standard directory-picker attributes; let the browser walk the
            // selected folder recursively and hand us every nested file.
            // @ts-expect-error webkitdirectory/directory aren't in React's input typings
            webkitdirectory=""
            directory=""
            className="hidden"
            onChange={(e) => handleFolder(e.target.files)}
          />
        </>
      }
    >
      <SearchStrip id={searchId} value={query} onChange={setQuery} placeholder="Search files">
        <ViewModeToggle value={viewMode} onChange={setViewMode} />
      </SearchStrip>

      {!searching && data ? (
        <nav
          aria-label="Folder path"
          className="flex flex-wrap items-center gap-1 px-8 pb-5 text-gc-faint text-sm"
        >
          {data.breadcrumbs.map((b, i) => (
            <span key={b.directoryId ?? "root"} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-3" />}
              <button
                type="button"
                onClick={() => setDirId(b.directoryId)}
                className="outline-none transition-colors duration-150 ease-snap hover:text-gc-ink focus-visible:text-gc-ink"
              >
                {b.label}
              </button>
            </span>
          ))}
        </nav>
      ) : null}

      <div className="px-8 pb-8">
        {error ? (
          <ErrorNote>{error instanceof Error ? error.message : "Something went wrong"}</ErrorNote>
        ) : loading ? (
          <Loading />
        ) : (
          <FileGrid
            directories={directories}
            files={files}
            fileActions={fileActions}
            folderActions={folderActions}
            empty={searching ? "No matching files" : "This folder is empty"}
            viewMode={viewMode}
          />
        )}
      </div>

      <TextDialog prompt={prompt} onClose={() => setPrompt(null)} />
    </DashPage>
  )
}
