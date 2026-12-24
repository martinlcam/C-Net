import { decrypt, getEncryptionPassword } from "@cnet/core"
import { db } from "@cnet/db"
import { infrastructureConfigs } from "@cnet/db/schema"
import {
  guestAddresses,
  HOST_HISTORY_KEY,
  HOST_HISTORY_LEN,
  logAuditAction,
  type PoolStatus,
  type ProxmoxGuestAction,
  ProxmoxService,
} from "@cnet/engine"
import { eq } from "drizzle-orm"
import type { Request as ExpressRequest } from "express"
import { Controller, Get, Path, Post, Query, Request, Response, Route, Security } from "tsoa"
import { getRedis } from "../lib/redis-client"
import { getUpsSummary } from "../lib/ups-status"
import { HttpError } from "../middleware/error.middleware"

interface ProxmoxErrorResponse {
  error: string
  message?: string
}

interface GuestActionResponse {
  success: boolean
  taskId: string
}

/** A guest plus the addresses its running interfaces hold (empty when stopped). */
export type OverviewGuest = {
  vmid: number
  name: string
  status: string
  /** "lxc" or "qemu". */
  type: string
  /** Which PVE node this guest lives on. */
  node: string
  /** CPU load as a fraction of one core (PVE convention), when running. */
  cpu: number | null
  cpus: number | null
  mem: number | null
  maxmem: number | null
  disk: number | null
  maxdisk: number | null
  netin: number | null
  netout: number | null
  uptimeSeconds: number | null
  ips: string[]
}

export type OverviewUps = {
  ts: number
  model: string | null
  status: string[]
  onBattery: boolean
  lowBattery: boolean
  chargePercent: number | null
  runtimeSeconds: number | null
  loadPercent: number | null
  loadWatts: number | null
  inputVoltage: number | null
  outputVoltage: number | null
}

export type OverviewStorage = {
  storage: string
  type: string
  active: boolean
  used: number | null
  total: number | null
  /** Set for ZFS storages whose pool is imported: health and raid level from zpool. */
  pool: { state: string; raid: string; scan: string; errors: string } | null
}

/** One of the node's recent tasks (backup, start, file push), newest first. */
export type OverviewTask = {
  upid: string
  type: string
  id: string | null
  user: string
  startedAt: number
  endedAt: number | null
  running: boolean
  ok: boolean | null
  status: string | null
}

export type OverviewService = {
  name: string
  description: string
  state: string
  running: boolean
  enabled: boolean
}

/** Status for one PVE node, including its storages, tasks and services. */
export type OverviewNode = {
  name: string
  uptimeSeconds: number | null
  cpuPercent: number
  cpuCores: number
  memoryUsed: number
  memoryTotal: number
  rootUsed: number
  rootTotal: number
  storages: OverviewStorage[]
  tasks: OverviewTask[]
  services: OverviewService[]
}

/**
 * Everything the dashboard's read-only environment panel shows, in one call.
 * Covers every node in the PVE cluster; uses the host token and is superuser-only.
 */
export type ProxmoxOverviewDTO = {
  fetchedAt: string
  nodes: OverviewNode[]
  guests: OverviewGuest[]
  ups: OverviewUps | null
}

/** Declared here rather than imported so tsoa can put it in the OpenAPI spec. */
export type RrdTimeframe = "hour" | "day"

/** One point of the node's RRD history; time in ms, cpu and iowait as fractions. */
export type RrdPointDTO = {
  time: number
  cpu: number
  iowait: number
  loadavg: number
  memused: number
  memtotal: number
  swapused: number
  netin: number
  netout: number
  arcsize: number
}

// The panel polls every 15 s and PVE answers a dozen calls per overview; one short
// cache keeps a second tab or a fast refresh from doubling the load on the host.
const OVERVIEW_TTL_MS = 10_000
let overviewCache: { at: number; value: ProxmoxOverviewDTO } | null = null
let overviewInFlight: Promise<ProxmoxOverviewDTO> | null = null
// RRD points are a minute apart at best, so a half-minute cache loses nothing.
const RRD_TTL_MS = 30_000
const rrdCache = new Map<string, { at: number; value: RrdPointDTO[] }>()

/** The host-global PVE token the overview reads with, or a 503 that says what to set. */
function hostProxmox(): ProxmoxService {
  const host = process.env.CNET_STORAGE_PVE_HOST
  const user = process.env.CNET_STORAGE_PVE_USER
  const token = process.env.CNET_STORAGE_PVE_TOKEN
  if (!host || !user || !token) {
    throw new HttpError(
      503,
      "Proxmox connection not configured: set CNET_STORAGE_PVE_HOST, CNET_STORAGE_PVE_USER and CNET_STORAGE_PVE_TOKEN"
    )
  }
  return new ProxmoxService(host, user, token)
}

/**
 * Audit action name per power verb. `satisfies` keeps the values as literals so
 * they still narrow to the audit_action enum rather than widening to string.
 */
const AUDIT_ACTIONS = {
  start: "VM_STARTED",
  stop: "VM_STOPPED",
  shutdown: "VM_SHUTDOWN",
  reboot: "VM_RESTARTED",
} as const satisfies Record<ProxmoxGuestAction, string>

/*
 * Guest inventory + power control for the proxbox node. Reading is open to every
 * signed-in user (the dashboard only shows things); the power verbs act on
 * host-global infrastructure with the host's own API token, so only the superuser
 * may call them.
 */
@Route("proxmox")
@Security("jwt")
export class ProxmoxController extends Controller {
  /*
   * Per-user credentials win when a row exists; otherwise fall back to the
   * host-global CNET_STORAGE_PVE_* token the storage controller already uses.
   * infrastructure_configs has never been populated, so without the fallback
   * every guest request 404s.
   */
  private async getProxmoxService(
    userId: string
  ): Promise<{ proxmox: ProxmoxService } | { error: string }> {
    const config = await db.query.infrastructureConfigs.findFirst({
      where: eq(infrastructureConfigs.userId, userId),
    })

    if (config) {
      const token = await decrypt(config.proxmoxToken, getEncryptionPassword())
      return { proxmox: new ProxmoxService(config.proxmoxHost, config.proxmoxUser, token) }
    }

    const host = process.env.CNET_STORAGE_PVE_HOST
    const user = process.env.CNET_STORAGE_PVE_USER
    const token = process.env.CNET_STORAGE_PVE_TOKEN

    if (!host || !user || !token) {
      return { error: "Proxmox configuration not found" }
    }

    return { proxmox: new ProxmoxService(host, user, token) }
  }

  /**
   * Run a power verb and audit it either way. Every outcome — including the
   * missing-config 404 — is recorded, so the audit log never silently skips an
   * attempt someone made against a guest.
   */
  private async runGuestAction(
    vmid: number,
    action: ProxmoxGuestAction,
    req: ExpressRequest
  ): Promise<GuestActionResponse | ProxmoxErrorResponse> {
    const user = req.user as { id: string }
    const ipAddress = req.ip || req.headers["x-forwarded-for"]?.toString() || undefined
    const audit = {
      userId: user.id,
      action: AUDIT_ACTIONS[action],
      resourceType: "vm",
      resourceId: String(vmid),
      ipAddress,
    }

    try {
      const result = await this.getProxmoxService(user.id)

      if ("error" in result) {
        await logAuditAction({ ...audit, status: "failed", errorMessage: result.error })
        this.setStatus(404)
        return { error: result.error }
      }

      const taskId = await result.proxmox.guestAction(vmid, action)
      await logAuditAction({ ...audit, status: "success" })

      return { success: true, taskId }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error"
      await logAuditAction({ ...audit, status: "failed", errorMessage: message })

      console.error(`Failed to ${action} VM ${vmid}:`, error)
      this.setStatus(500)
      return { error: `Failed to ${action} VM`, message }
    }
  }

  /* GET /proxmox/overview — read-only snapshot of the proxbox environment. */
  @Get("overview")
  @Response<ProxmoxErrorResponse>(503, "Not configured")
  public async getOverview(): Promise<ProxmoxOverviewDTO> {
    const proxmox = hostProxmox()
    if (overviewCache && Date.now() - overviewCache.at < OVERVIEW_TTL_MS) return overviewCache.value
    overviewInFlight ??= buildOverview(proxmox).finally(() => {
      overviewInFlight = null
    })
    const value = await overviewInFlight
    overviewCache = { at: Date.now(), value }
    return value
  }

  /*
   * GET /proxmox/overview/rrd?timeframe=hour|day — the node's RRD history, oldest first, so
   * the panel can show more than the agent's three-minute buffer.
   */
  @Get("overview/rrd")
  @Response<ProxmoxErrorResponse>(503, "Not configured")
  public async getOverviewRrd(
    @Query() timeframe: RrdTimeframe = "hour",
    @Query() node?: string
  ): Promise<RrdPointDTO[]> {
    const proxmox = hostProxmox()
    const nodeName = node || process.env.CNET_STORAGE_PVE_NODE || "proxbox"
    const key = `${nodeName}:${timeframe}`
    const cached = rrdCache.get(key)
    if (cached && Date.now() - cached.at < RRD_TTL_MS) return cached.value
    const value = await proxmox.getNodeRrd(nodeName, timeframe)
    rrdCache.set(key, { at: Date.now(), value })
    return value
  }

  /*
   * GET /proxmox/overview/history — the host agent's recent frames, oldest first, so the
   * live panel's charts are full on arrival. Shapes are the agent's; see
   * packages/engine host-live.ts. Returned as unknown for the OpenAPI schema.
   */
  @Get("overview/history")
  public async getOverviewHistory(): Promise<unknown[]> {
    const raw = await getRedis().lrange(HOST_HISTORY_KEY, 0, HOST_HISTORY_LEN - 1)
    const frames: unknown[] = []
    for (const r of raw) {
      try {
        frames.push(JSON.parse(r))
      } catch {
        /* skip a malformed frame */
      }
    }
    return frames.reverse()
  }

  /* GET /proxmox/nodes */
  @Get("nodes")
  @Response<ProxmoxErrorResponse>(404, "Config not found")
  @Response<ProxmoxErrorResponse>(500, "Server error")
  public async getNodes(
    @Request() req: ExpressRequest
  ): Promise<{ data: unknown } | ProxmoxErrorResponse> {
    try {
      const user = req.user as { id: string }
      const result = await this.getProxmoxService(user.id)

      if ("error" in result) {
        this.setStatus(404)
        return { error: result.error }
      }

      const nodes = await result.proxmox.getNodes()
      return { data: nodes }
    } catch (error) {
      console.error("Failed to fetch Proxmox nodes:", error)
      this.setStatus(500)
      return {
        error: "Failed to fetch nodes",
        message: error instanceof Error ? error.message : "Unknown error",
      }
    }
  }

  /* GET /proxmox/vms */
  @Get("vms")
  @Response<ProxmoxErrorResponse>(404, "Config not found")
  @Response<ProxmoxErrorResponse>(500, "Server error")
  public async getVMs(
    @Request() req: ExpressRequest
  ): Promise<{ data: unknown } | ProxmoxErrorResponse> {
    try {
      const user = req.user as { id: string }
      const result = await this.getProxmoxService(user.id)

      if ("error" in result) {
        this.setStatus(404)
        return { error: result.error }
      }

      const vms = await result.proxmox.getAllVMs()
      return { data: vms }
    } catch (error) {
      console.error("Failed to fetch VMs:", error)
      this.setStatus(500)
      return {
        error: "Failed to fetch VMs",
        message: error instanceof Error ? error.message : "Unknown error",
      }
    }
  }

  /* POST /proxmox/vms/{vmid}/start */
  @Security("jwt", ["superuser"])
  @Post("vms/{vmid}/start")
  @Response<ProxmoxErrorResponse>(404, "Config not found")
  @Response<ProxmoxErrorResponse>(500, "Server error")
  public async startVM(
    @Path() vmid: number,
    @Request() req: ExpressRequest
  ): Promise<GuestActionResponse | ProxmoxErrorResponse> {
    return this.runGuestAction(vmid, "start", req)
  }

  /* POST /proxmox/vms/{vmid}/stop — hard power-off */
  @Security("jwt", ["superuser"])
  @Post("vms/{vmid}/stop")
  @Response<ProxmoxErrorResponse>(404, "Config not found")
  @Response<ProxmoxErrorResponse>(500, "Server error")
  public async stopVM(
    @Path() vmid: number,
    @Request() req: ExpressRequest
  ): Promise<GuestActionResponse | ProxmoxErrorResponse> {
    return this.runGuestAction(vmid, "stop", req)
  }

  /* POST /proxmox/vms/{vmid}/shutdown — graceful, guest may refuse */
  @Security("jwt", ["superuser"])
  @Post("vms/{vmid}/shutdown")
  @Response<ProxmoxErrorResponse>(404, "Config not found")
  @Response<ProxmoxErrorResponse>(500, "Server error")
  public async shutdownVM(
    @Path() vmid: number,
    @Request() req: ExpressRequest
  ): Promise<GuestActionResponse | ProxmoxErrorResponse> {
    return this.runGuestAction(vmid, "shutdown", req)
  }

  /* POST /proxmox/vms/{vmid}/restart */
  @Security("jwt", ["superuser"])
  @Post("vms/{vmid}/restart")
  @Response<ProxmoxErrorResponse>(404, "Config not found")
  @Response<ProxmoxErrorResponse>(500, "Server error")
  public async restartVM(
    @Path() vmid: number,
    @Request() req: ExpressRequest
  ): Promise<GuestActionResponse | ProxmoxErrorResponse> {
    return this.runGuestAction(vmid, "reboot", req)
  }
}

async function buildNodeOverview(proxmox: ProxmoxService, nodeName: string): Promise<OverviewNode> {
  const [status, storages, pools, tasks, services] = await Promise.all([
    proxmox.getNodeStatus(nodeName),
    proxmox.getNodeStorages(nodeName),
    proxmox.getPoolStatuses(nodeName).catch((): PoolStatus[] => []),
    proxmox.getNodeTasks(nodeName, 50).catch((): OverviewTask[] => []),
    proxmox.getNodeServices(nodeName).catch((): OverviewService[] => []),
  ])
  const poolByName = new Map(pools.map((p) => [p.name, p]))
  return {
    name: nodeName,
    uptimeSeconds: status.uptime ?? null,
    cpuPercent: status.cpu.usage,
    cpuCores: status.cpu.cores,
    memoryUsed: status.memory.used,
    memoryTotal: status.memory.total,
    rootUsed: status.disk.used,
    rootTotal: status.disk.total,
    storages: storages
      .map((st) => {
        const pool = st.type === "zfspool" ? poolByName.get(st.storage) : undefined
        return {
          storage: st.storage,
          type: st.type,
          active: st.active === 1,
          used: st.used ?? null,
          total: st.total ?? null,
          pool: pool
            ? { state: pool.state, raid: pool.raid, scan: pool.scan.raw, errors: pool.errors }
            : null,
        }
      })
      .sort((a, b) => a.storage.localeCompare(b.storage)),
    tasks,
    services,
  }
}

async function buildOverview(proxmox: ProxmoxService): Promise<ProxmoxOverviewDTO> {
  const primaryNode = process.env.CNET_STORAGE_PVE_NODE || "proxbox"
  const [pveNodes, guests, ups] = await Promise.all([
    proxmox.getNodes(),
    proxmox.getAllVMs(),
    getUpsSummary(),
  ])
  const nodeNames = pveNodes
    .map((n) => n.node)
    .sort((a, b) => {
      if (a === primaryNode) return -1
      if (b === primaryNode) return 1
      return a.localeCompare(b)
    })
  const nodes = await Promise.all(nodeNames.map((n) => buildNodeOverview(proxmox, n)))
  const withIps: OverviewGuest[] = await Promise.all(
    guests.map(async (g): Promise<OverviewGuest> => {
      let ips: string[] = []
      if (g.type === "lxc" && g.status === "running") {
        ips = guestAddresses(await proxmox.getLxcInterfaces(g.node, g.vmid))
      }
      return {
        vmid: g.vmid,
        name: g.name ?? "",
        status: g.status,
        type: g.type ?? "qemu",
        node: g.node,
        cpu: g.cpu ?? null,
        cpus: g.cpus ?? null,
        mem: g.mem ?? null,
        maxmem: g.maxmem ?? null,
        disk: g.disk ?? null,
        maxdisk: g.maxdisk ?? null,
        netin: g.netin ?? null,
        netout: g.netout ?? null,
        uptimeSeconds: g.uptime ?? null,
        ips,
      }
    })
  )
  return {
    fetchedAt: new Date().toISOString(),
    nodes,
    guests: withIps.sort((a, b) => a.vmid - b.vmid),
    ups,
  }
}
