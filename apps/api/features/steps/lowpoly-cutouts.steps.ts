import assert from "node:assert/strict"
import { getLowpolyCutoutsQueue, getRedisConnectionOptions, QUEUE_NAMES } from "@cnet/core"
import { db } from "@cnet/db"
import { users } from "@cnet/db/schema"
import { Given, Then, When } from "@cucumber/cucumber"
import { Worker } from "bullmq"
import jwt from "jsonwebtoken"
import { type InviteWorld, runtime } from "../support/world"

type Created = { id: string }
type Status = { state: string; ahead?: number; error?: string; png?: string }

// a 1x1 PNG stands in for both the photo and the cut-out
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

const sent: WeakMap<InviteWorld, string[]> = new WeakMap()

async function send(world: InviteWorld, body: Uint8Array, contentType: string) {
  const r = await fetch(`${runtime.baseUrl}/utilities/cutouts`, {
    method: "POST",
    headers: { ...world.headers(), "Content-Type": contentType },
    body,
  })
  world.res = { status: r.status, body: await r.json().catch(() => null) }
  if (r.status === 201) {
    const ids = sent.get(world) ?? []
    ids.push((world.res.body as Created).id)
    sent.set(world, ids)
  }
}

function lastId(world: InviteWorld, which = -1): string {
  const id = sent.get(world)?.at(which)
  if (!id) throw new Error("no photo was sent")
  return id
}

async function status(world: InviteWorld, id: string): Promise<Status> {
  const res = await world.get(`/utilities/cutouts/${id}`)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return res.body as Status
}

/** Act as the worker for one job: finish it with `run`, then stop. */
async function work(run: () => Promise<{ png: string }>) {
  const worker = new Worker(QUEUE_NAMES.LOWPOLY_CUTOUTS, run, {
    connection: getRedisConnectionOptions(),
  })
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("no cut-out job arrived")), 5000)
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

Given("the cut-out queue is empty", async () => {
  await getLowpolyCutoutsQueue().obliterate({ force: true })
})

When("I send a pet photo to be cut out", async function (this: InviteWorld) {
  await send(this, PNG, "image/png")
})

When("I send another pet photo to be cut out", async function (this: InviteWorld) {
  await send(this, PNG, "image/jpeg")
})

When("I send a text file to be cut out", async function (this: InviteWorld) {
  await send(this, new TextEncoder().encode("not a picture"), "text/plain")
})

When("I send a {int} MB photo to be cut out", async function (this: InviteWorld, mb: number) {
  await send(this, new Uint8Array(mb * 1024 * 1024), "image/jpeg")
})

When("the worker cuts it out", async () => {
  await work(async () => ({ png: PNG.toString("base64") }))
})

When("the worker fails with {string}", async (why: string) => {
  await work(async () => {
    throw new Error(why)
  })
})

When("someone else asks for my cut-out", async function (this: InviteWorld) {
  const id = lastId(this)
  const email = "super@bdd.local"
  const [row] = await db
    .insert(users)
    .values({ email, name: "BDD Super" })
    .onConflictDoUpdate({ target: users.email, set: { name: "BDD Super" } })
    .returning({ id: users.id })
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? ""
  this.token = jwt.sign({ id: row.id, sub: row.id, email, name: "BDD Super" }, secret, {
    expiresIn: "1h",
  })
  await this.get(`/utilities/cutouts/${id}`)
})

Then(
  "the cut-out is {string} with {int} photo(s) ahead",
  async function (this: InviteWorld, state: string, ahead: number) {
    const s = await status(this, lastId(this))
    assert.equal(s.state, state)
    assert.equal(s.ahead, ahead)
  }
)

Then(
  "the second cut-out is {string} with {int} photo(s) ahead",
  async function (this: InviteWorld, state: string, ahead: number) {
    const s = await status(this, lastId(this, 1))
    assert.equal(s.state, state)
    assert.equal(s.ahead, ahead)
  }
)

Then(
  "the cut-out is {string} and comes with the picture",
  async function (this: InviteWorld, state: string) {
    const s = await status(this, lastId(this))
    assert.equal(s.state, state)
    assert.equal(s.png, PNG.toString("base64"))
  }
)

Then("asking for the cut-out again finds nothing", async function (this: InviteWorld) {
  const res = await this.get(`/utilities/cutouts/${lastId(this)}`)
  assert.equal(res.status, 404)
})

Then(
  "the cut-out is {string} because {string}",
  async function (this: InviteWorld, state: string, why: string) {
    const s = await status(this, lastId(this))
    assert.equal(s.state, state)
    assert.equal(s.error, why)
  }
)
