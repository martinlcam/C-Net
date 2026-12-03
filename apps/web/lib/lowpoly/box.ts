// Talking to the box for Low Poly Pets: send a photo for a job (a cut-out or a face), then ask
// every second how it's going until the result is ready.

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
const POLL_MS = 1000

export type Progress = (message: string) => void

type JobStatus<T> =
  | { state: "waiting"; ahead: number }
  | { state: "working" }
  | ({ state: "done" } & T)
  | { state: "failed"; error: string }

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { credentials: "include", ...init })
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: res.statusText }))
    throw new Error(body.message || `The server said ${res.status}`)
  }
  return res.json() as Promise<T>
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Queue a JPEG at `path` (e.g. "/utilities/cutouts") and wait for the result. `working` is what
 * the status line says while the box is busy with this photo.
 */
export async function sendToBox<T>(
  path: string,
  photo: Blob,
  progress: Progress,
  working: string
): Promise<T> {
  const { id } = await api<{ id: string }>(path, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg" },
    body: photo,
  })
  for (;;) {
    const s = await api<JobStatus<T>>(`${path}/${id}`)
    if (s.state === "done") return s
    if (s.state === "failed") throw new Error(s.error)
    progress(
      s.state === "working"
        ? working
        : s.ahead > 0
          ? `Waiting for the server: ${s.ahead} photo${s.ahead === 1 ? "" : "s"} ahead`
          : "Waiting for the server…"
    )
    await wait(POLL_MS)
  }
}
