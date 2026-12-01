import { type BayCommand, type BayCommandReply, PROXBOX_BAY_MAP } from "@cnet/engine"
import { type ExecResult, exec, within } from "./exec"
import { byPathForDev, devForSerial } from "./probes"

/** Serials whose locate LED is currently being driven (reflected in live frames). */
export const locating = new Set<string>()

type Outcome = string | { output: string; pending?: boolean }

const QUICK_MS = 15_000
const STATUS_MS = 8000

/*
 * zpool scrub/offline/online/replace each wait for the pool to commit a transaction. On a
 * busy pool that takes far longer than anyone waits on a button: during a scrub this box
 * spends 20 s or more on each one. So the agent answers once it has waited ANSWER_MS, says
 * the command is still applying, and lets it finish on its own.
 */
const ANSWER_MS = 12_000
const ZPOOL_GIVE_UP_MS = 10 * 60_000

/** zpool commands still running, keyed by what they are doing to which pool. */
const applying = new Map<string, Promise<ExecResult>>()

/** Which pool a serial currently belongs to (from `zpool status`), or undefined. */
async function poolForSerial(serial: string): Promise<string | undefined> {
  const r = await exec("zpool", ["status"], STATUS_MS)
  let current = ""
  for (const raw of r.out.split("\n")) {
    const line = raw.trim()
    const m = line.match(/^pool:\s+(\S+)/)
    if (m) {
      current = m[1]
      continue
    }
    if (line.includes(serial)) return current
  }
  return undefined
}

async function locate(serial: string, on: boolean): Promise<Outcome> {
  const dev = devForSerial(serial)
  if (!dev) return `No device for serial ${serial}`
  // ledCapable is a property of the physical port (HBA), resolved via by-path.
  const byPath = byPathForDev(dev.replace("/dev/", ""))
  const slot = byPath ? PROXBOX_BAY_MAP.find((s) => s.byPath === byPath) : undefined
  if (!slot?.ledCapable) return "Locate LED not available on this bay (AHCI/unknown)"
  const r = await exec("ledctl", [on ? `locate=${dev}` : `locate_off=${dev}`], QUICK_MS)
  if (!r.ok) return failure(r, "ledctl")
  if (on) locating.add(serial)
  else locating.delete(serial)
  return { output: `locate ${on ? "on" : "off"} ${serial} (${dev})` }
}

/** Serials of every leaf vdev in a pool, parsed from `zpool status <pool>`. */
async function poolMembers(pool: string): Promise<string[]> {
  const r = await exec("zpool", ["status", pool], STATUS_MS)
  const serials: string[] = []
  for (const raw of r.out.split("\n")) {
    const m = raw.trim().match(/^ata-\S+_([A-Za-z0-9]+)\s/)
    if (m) serials.push(m[1])
  }
  return serials
}

async function spinOne(serial: string): Promise<string> {
  const dev = devForSerial(serial)
  if (!dev) return `${serial}: no device`
  const r = await exec("hdparm", ["-y", dev], QUICK_MS)
  return `${serial}: ${r.ok ? "spun down" : failure(r, "hdparm")}`
}

async function spindown(args: Record<string, unknown>): Promise<Outcome> {
  // Whole-pool spindown is an explicit, deliberate action — it bypasses the
  // single-drive raidz guard (the user is choosing to park the entire pool).
  if (args.pool) {
    const pool = String(args.pool)
    const members = await poolMembers(pool)
    if (members.length === 0) return `No drives found in pool ${pool}`
    const results = await Promise.all(members.map(spinOne))
    return { output: `pool ${pool}: ${results.join("; ")}` }
  }

  // Single-drive spindown: never park an active raidz member by accident.
  const serial = String(args.serial)
  if ((await poolForSerial(serial)) === "tank_main") {
    return "Refusing: drive is an active tank_main (raidz3) member — use whole-pool spindown to override"
  }
  const dev = devForSerial(serial)
  if (!dev) return `No device for serial ${serial}`
  const r = await exec("hdparm", ["-y", dev], QUICK_MS)
  if (!r.ok) return failure(r, "hdparm")
  return { output: `spindown ${serial} (${dev})` }
}

function failure(r: ExecResult, what: string): string {
  if (r.timedOut) return `${what} did not finish in time`
  return r.out || `${what} failed`
}

async function zpool(args: Record<string, unknown>): Promise<Outcome> {
  const action = String(args.action || "")
  const pool = String(args.pool || "")
  if (!pool) return "Missing pool"
  // target/newTarget are zpool vdev identifiers (by-id names) supplied by the API.
  const plans: Record<string, { argv: string[]; done: string } | undefined> = {
    scrub: { argv: ["scrub", pool], done: `scrub started on ${pool}` },
    offline: { argv: ["offline", pool, String(args.target)], done: `offlined ${args.target}` },
    online: { argv: ["online", pool, String(args.target)], done: `onlined ${args.target}` },
    replace: {
      argv: ["replace", pool, String(args.target), String(args.newTarget)],
      done: `replacing ${args.target} -> ${args.newTarget}`,
    },
  }
  const plan = plans[action]
  if (!plan) return `Unknown zpool action: ${action}`

  // A second press while the first is still applying would only queue behind it.
  const key = plan.argv.join(" ")
  if (applying.has(key)) {
    return { output: `zpool ${key} is still applying from the earlier request`, pending: true }
  }

  const work = exec("zpool", plan.argv, ZPOOL_GIVE_UP_MS)
  applying.set(key, work)
  // exec never rejects: a failed command settles with ok false
  void work.then((r) => {
    applying.delete(key)
    if (!r.ok) console.error(`[bayd] zpool ${key} failed: ${failure(r, "zpool")}`)
  })

  const r = await within(work, ANSWER_MS)
  if (r === null) {
    void work.then((late) => {
      if (late.ok) console.log(`[bayd] zpool ${key} applied after the reply`)
    })
    return { output: `zpool ${key} sent; the pool is busy and still applying it`, pending: true }
  }
  return r.ok ? { output: r.out || plan.done } : failure(r, "zpool")
}

/** Execute a verified command and produce a reply. */
export async function executeCommand(cmd: BayCommand): Promise<BayCommandReply> {
  try {
    let res: Outcome
    if (cmd.verb === "locate") {
      res = await locate(String(cmd.args.serial), Boolean(cmd.args.on))
    } else if (cmd.verb === "spindown") {
      res = await spindown(cmd.args)
    } else if (cmd.verb === "zpool") {
      res = await zpool(cmd.args)
    } else {
      res = `Unknown verb: ${cmd.verb}`
    }
    if (typeof res === "string") return { id: cmd.id, ok: false, error: res }
    return { id: cmd.id, ok: true, output: res.output, pending: res.pending }
  } catch (e) {
    return { id: cmd.id, ok: false, error: e instanceof Error ? e.message : "command failed" }
  }
}
