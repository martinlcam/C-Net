import { getRedisConnectionOptions, QUEUE_NAMES } from "@cnet/core"
import { db } from "@cnet/db"
import { users } from "@cnet/db/schema"
import { Worker } from "bullmq"
import jwt from "jsonwebtoken"
import type { InviteWorld } from "./world"

/** Act as the Low Poly Pets worker for one job: finish it with `run`, then stop. */
export async function work(run: () => Promise<unknown>) {
  const worker = new Worker(QUEUE_NAMES.LOWPOLY_CUTOUTS, run, {
    connection: getRedisConnectionOptions(),
  })
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("no job arrived")), 5000)
      const done = () => {
        clearTimeout(timer)
        resolve()
      }
      worker.on("completed", done)
      worker.on("failed", done)
    })
  } finally {
    await worker.close()
  }
}

/** Sign the scenario in as a second user, so it can try to collect the first one's jobs. */
export async function becomeSomeoneElse(world: InviteWorld) {
  const email = "super@bdd.local"
  const [row] = await db
    .insert(users)
    .values({ email, name: "BDD Super" })
    .onConflictDoUpdate({ target: users.email, set: { name: "BDD Super" } })
    .returning({ id: users.id })
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? ""
  world.token = jwt.sign({ id: row.id, sub: row.id, email, name: "BDD Super" }, secret, {
    expiresIn: "1h",
  })
}
