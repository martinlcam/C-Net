// Low Poly Pets keeps everything in the user's vault instead of the browser: a "Low Poly Pets"
// folder holds one file per pet on the board plus board.json (where each pet sits), and a
// "Versions" folder inside it holds the saved versions. All of them are plain JSON in the same
// shape as the original presets.json, so they can be downloaded and shared like any file.

import {
  createDir,
  deleteFile,
  listDir,
  purgeFile,
  uploadFile,
  type VaultFile,
  vaultUrl,
} from "../vault-api"
import {
  APP,
  type BoardSpot,
  isPetFileName,
  type PetFileKind,
  parsePetFile,
  petFileBody,
  type SavedPet,
} from "./saved"

export const FOLDER = "Low Poly Pets"
export const VERSIONS = "Versions"
export const BOARD_FILE = "board.json"

export type Listing = {
  /** False on a first visit: nothing has been saved yet, so the samples are shown. */
  exists: boolean
  pets: VaultFile[]
  versions: VaultFile[]
  board: VaultFile | null
}

type Board = { board: BoardSpot[]; hideStage?: boolean }

export type SaveState = { kind: "saving" } | { kind: "saved" } | { kind: "failed"; error: string }

async function readJson(file: VaultFile): Promise<unknown> {
  const res = await fetch(vaultUrl(file.previewUrl), { credentials: "include" })
  if (!res.ok) throw new Error(`Could not open ${file.filename} (${res.status})`)
  return res.json()
}

export async function readPet(file: VaultFile): Promise<SavedPet | null> {
  return parsePetFile(await readJson(file))
}

export async function readBoard(file: VaultFile): Promise<Board> {
  const raw = (await readJson(file)) as Partial<Board> | null
  return {
    board: Array.isArray(raw?.board) ? raw.board : [],
    hideStage: raw?.hideStage === true,
  }
}

/**
 * Reads and writes the folder. Writes to one file run one after another, and a write that
 * is still waiting is replaced by a newer one, so fast edits end in one upload of the latest.
 */
export class PetStore {
  private folderId: string | null = null
  private versionsId: string | null = null
  private making: Promise<void> | null = null
  /** Vault file id for each key ("pet:<id>", "board"), so a save replaces the last one. */
  private files = new Map<string, string>()
  private running = new Map<string, Promise<void>>()
  private waiting = new Map<string, () => Promise<void>>()

  async list(): Promise<Listing> {
    const root = await listDir(null)
    const folder = root.directories.find((d) => d.name === FOLDER)
    if (!folder) return { exists: false, pets: [], versions: [], board: null }
    this.folderId = folder.id
    const inside = await listDir(folder.id)
    const versionsDir = inside.directories.find((d) => d.name === VERSIONS)
    this.versionsId = versionsDir?.id ?? null
    const versions = versionsDir ? (await listDir(versionsDir.id)).files : []
    const board = inside.files.find((f) => f.filename === BOARD_FILE) ?? null
    if (board) this.files.set("board", board.id)
    return {
      exists: true,
      pets: inside.files.filter((f) => isPetFileName(f.filename)),
      versions: versions.filter((f) => f.filename.endsWith(".json")),
      board,
    }
  }

  /** Remember which vault file holds a pet that was loaded from it. */
  track(petId: string, fileId: string): void {
    this.files.set(`pet:${petId}`, fileId)
  }

  private async folders(): Promise<{ folderId: string; versionsId: string }> {
    this.making ??= (async () => {
      if (!this.folderId) this.folderId = (await createDir(null, FOLDER)).id
      if (!this.versionsId) this.versionsId = (await createDir(this.folderId, VERSIONS)).id
    })().finally(() => {
      this.making = null
    })
    await this.making
    return { folderId: this.folderId as string, versionsId: this.versionsId as string }
  }

  private async put(dirId: string, name: string, body: string, replace?: string) {
    const file = new File([body], name, { type: "application/json" })
    const saved = await uploadFile(file, dirId, undefined, { replaceFileId: replace })
    // replacing moves the old copy to the trash; autosaves would fill it, so drop it for good
    if (replace) await purgeFile(replace).catch(() => undefined)
    return saved
  }

  constructor(private readonly report: (state: SaveState) => void = () => undefined) {}

  /** Run `job` for `key` after any write already going; a newer job replaces a waiting one. */
  private queue(key: string, job: () => Promise<void>): void {
    if (this.running.has(key)) {
      this.waiting.set(key, job)
      return
    }
    this.report({ kind: "saving" })
    const run = job()
      .then(() => {
        this.failed.delete(key)
      })
      .catch((err: unknown) => {
        this.failed.set(key, err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        this.running.delete(key)
        const next = this.waiting.get(key)
        if (next) {
          this.waiting.delete(key)
          this.queue(key, next)
          return
        }
        if (this.running.size === 0) {
          const error = [...this.failed.values()][0]
          this.report(error ? { kind: "failed", error } : { kind: "saved" })
        }
      })
    this.running.set(key, run)
  }

  private failed = new Map<string, string>()

  /** True while any write is going or waiting. */
  get busy(): boolean {
    return this.running.size > 0 || this.waiting.size > 0
  }

  savePet(pet: SavedPet, fileName: string): void {
    const key = `pet:${pet.id}`
    this.queue(key, async () => {
      const { folderId } = await this.folders()
      const saved = await this.put(folderId, fileName, petFileBody("pet", pet), this.files.get(key))
      this.files.set(key, saved.id)
    })
  }

  saveBoard(board: Board): void {
    this.queue("board", async () => {
      const { folderId } = await this.folders()
      const body = JSON.stringify({ app: APP, ...board })
      const saved = await this.put(folderId, BOARD_FILE, body, this.files.get("board"))
      this.files.set("board", saved.id)
    })
  }

  /** Take a pet off the board; its file goes to the vault's trash. */
  async removePet(petId: string): Promise<void> {
    const key = `pet:${petId}`
    this.waiting.delete(key)
    await this.running.get(key)?.catch(() => undefined)
    const id = this.files.get(key)
    this.files.delete(key)
    if (id) await deleteFile(id)
  }

  async saveVersion(version: SavedPet, fileName: string): Promise<VaultFile> {
    const { versionsId } = await this.folders()
    return this.put(versionsId, fileName, petFileBody("version" satisfies PetFileKind, version))
  }

  /** The version's file goes to the vault's trash. */
  removeVersion(fileId: string): Promise<unknown> {
    return deleteFile(fileId)
  }
}
