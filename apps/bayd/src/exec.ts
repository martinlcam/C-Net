import { spawn } from "node:child_process"

export type ExecResult = { ok: boolean; out: string; timedOut: boolean }

/**
 * Run a command without blocking the agent's event loop, so live frames and other commands
 * keep flowing while it runs.
 *
 * It always settles by `timeoutMs`, even when the child cannot be killed: a read stuck on a
 * dying drive sits in uninterruptible sleep and ignores SIGKILL until the kernel gives up.
 */
export function exec(cmd: string, args: string[], timeoutMs: number): Promise<ExecResult> {
  return new Promise((resolve) => {
    let out = ""
    let settled = false
    const settle = (result: ExecResult) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    }

    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] })
    const timer = setTimeout(() => {
      child.kill("SIGKILL")
      settle({ ok: false, out: out.trim(), timedOut: true })
    }, timeoutMs)

    child.stdout.on("data", (chunk) => {
      out += chunk
    })
    child.stderr.on("data", (chunk) => {
      out += chunk
    })
    child.on("error", (e) => settle({ ok: false, out: e.message, timedOut: false }))
    child.on("close", (code) => settle({ ok: code === 0, out: out.trim(), timedOut: false }))
  })
}

/** The result if it arrives within `ms`, otherwise null while the work carries on. */
export function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), ms)
    work.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}
