import assert from "node:assert/strict"
import { Then, When } from "@cucumber/cucumber"
import { becomeSomeoneElse, work } from "../support/lowpoly-queue"
import { type InviteWorld, runtime } from "../support/world"

type Created = { id: string }
type Status = { state: string; ahead?: number; error?: string; face?: unknown }

// a 1x1 PNG stands in for the photo
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)
const FACE = {
  found: true,
  score: 0.9,
  box: [1, 1, 8, 8],
  leftEye: [3, 3],
  rightEye: [6, 3],
  nose: [4.5, 6],
}

const sent: WeakMap<InviteWorld, string[]> = new WeakMap()

async function send(world: InviteWorld, body: Uint8Array, contentType: string) {
  const r = await fetch(`${runtime.baseUrl}/utilities/faces`, {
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

function lastId(world: InviteWorld): string {
  const id = sent.get(world)?.at(-1)
  if (!id) throw new Error("no photo was sent for a face")
  return id
}

async function status(world: InviteWorld): Promise<Status> {
  const res = await world.get(`/utilities/faces/${lastId(world)}`)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return res.body as Status
}

When("I send a pet photo to find its face", async function (this: InviteWorld) {
  await send(this, PNG, "image/png")
})

When("I send a text file to find its face", async function (this: InviteWorld) {
  await send(this, new TextEncoder().encode("not a picture"), "text/plain")
})

When("I send a {int} MB photo to find its face", async function (this: InviteWorld, mb: number) {
  await send(this, new Uint8Array(mb * 1024 * 1024), "image/jpeg")
})

When("the worker finds the face", async () => {
  await work(async () => ({ face: FACE }))
})

When("someone else asks for my face", async function (this: InviteWorld) {
  const id = lastId(this)
  await becomeSomeoneElse(this)
  await this.get(`/utilities/faces/${id}`)
})

When("I ask for it as a cut-out", async function (this: InviteWorld) {
  await this.get(`/utilities/cutouts/${lastId(this)}`)
})

Then(
  "the face job is {string} with {int} photo(s) ahead",
  async function (this: InviteWorld, state: string, ahead: number) {
    const s = await status(this)
    assert.equal(s.state, state)
    assert.equal(s.ahead, ahead)
  }
)

Then(
  "the face job is {string} and comes with the eyes and nose",
  async function (this: InviteWorld, state: string) {
    const s = await status(this)
    assert.equal(s.state, state)
    assert.deepEqual(s.face, FACE)
  }
)

Then("asking for the face again finds nothing", async function (this: InviteWorld) {
  const res = await this.get(`/utilities/faces/${lastId(this)}`)
  assert.equal(res.status, 404)
})

Then(
  "the face job is {string} because {string}",
  async function (this: InviteWorld, state: string, why: string) {
    const s = await status(this)
    assert.equal(s.state, state)
    assert.equal(s.error, why)
  }
)
