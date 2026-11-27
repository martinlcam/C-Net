import { getNotificationsQueue, getRedisConnectionOptions, QUEUE_NAMES } from "@cnet/core"
import { db } from "@cnet/db"
import { serviceCredentials, serviceStatuses } from "@cnet/db/schema"
import { type Job, Worker } from "bullmq"
import { eq } from "drizzle-orm"

type ServiceName = "pi-hole" | "plex" | "minecraft" | "nas"

const SERVICES: ServiceName[] = ["pi-hole", "plex", "minecraft", "nas"]

interface HealthCheckJobData {
  service?: ServiceName
}

interface ServiceHealthCheck {
  service: string
  status: "up" | "down" | "degraded"
  responseTime?: number
  errorMessage?: string
}

const FAILED = "Health check failed"

/* Where each service answers, and what counts as alive. */
const PROBES: Record<ServiceName, { path: string; healthy: (response: Response) => boolean }> = {
  "pi-hole": { path: "/admin/api.php?summaryRaw&auth=", healthy: (r) => r.status === 200 },
  plex: { path: "/", healthy: (r) => r.ok },
  // No Minecraft protocol here: anything short of a server error means the port answers.
  minecraft: { path: "", healthy: (r) => r.status < 500 },
  nas: { path: "/api/v2.0/system/info", healthy: (r) => r.ok },
}

async function probe(service: ServiceName, hostname: string, port: number): Promise<boolean> {
  const { path, healthy } = PROBES[service]
  try {
    const response = await fetch(`http://${hostname}:${port}${path}`, {
      signal: AbortSignal.timeout(5000),
    })
    return healthy(response)
  } catch {
    return false
  }
}

/** Probe one service, record the result, and raise an alert if it has just gone down. */
async function checkService(service: ServiceName): Promise<ServiceHealthCheck> {
  try {
    const startTime = Date.now()
    const credentials = await db.query.serviceCredentials.findFirst({
      where: eq(serviceCredentials.service, service),
    })
    if (!credentials) {
      return { service, status: "down", errorMessage: "Service credentials not configured" }
    }

    const isHealthy = await probe(service, credentials.hostname, credentials.port)
    const responseTime = Date.now() - startTime
    const status: ServiceHealthCheck["status"] = isHealthy ? "up" : "down"

    // Read the last status before overwriting it, so "was up, now down" can be seen.
    const previous = await db.query.serviceStatuses.findFirst({
      where: eq(serviceStatuses.service, service),
    })
    const row = {
      status,
      lastCheck: new Date(),
      responseTime,
      errorMessage: isHealthy ? null : FAILED,
    }
    await db
      .insert(serviceStatuses)
      .values({ service, ...row })
      .onConflictDoUpdate({ target: serviceStatuses.service, set: row })

    if (!isHealthy && previous?.status === "up") {
      await getNotificationsQueue().add("service-down", {
        service,
        message: `Service ${service} is now down`,
        responseTime,
      })
    }

    return { service, status, responseTime, errorMessage: isHealthy ? undefined : FAILED }
  } catch (error) {
    console.error(`Health check failed for ${service}:`, error)
    return {
      service,
      status: "down",
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    }
  }
}

/* Health check worker.
 * Checks health of Pi-hole, Plex, Minecraft, and NAS services every 2 minutes.
 */
export function createHealthCheckerWorker(): Worker {
  const worker = new Worker<HealthCheckJobData>(
    QUEUE_NAMES.HEALTH_CHECKS,
    async (job: Job<HealthCheckJobData>) => {
      // Side by side, so one service timing out does not hold up the others.
      const results = await Promise.all(
        (job.data.service ? [job.data.service] : SERVICES).map(checkService)
      )
      return {
        success: true,
        results,
        timestamp: new Date().toISOString(),
      }
    },
    {
      connection: getRedisConnectionOptions(),
      concurrency: 1,
      removeOnComplete: {
        age: 3600,
        count: 100,
      },
      removeOnFail: {
        age: 24 * 3600,
      },
    }
  )

  worker.on("completed", (job) => {
    console.log(`Health check job ${job.id} completed`)
  })

  worker.on("failed", (job, err) => {
    console.error(`Health check job ${job?.id} failed:`, err)
  })

  return worker
}
