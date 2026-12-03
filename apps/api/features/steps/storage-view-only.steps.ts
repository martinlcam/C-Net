import assert from "node:assert/strict"
import { Then, When } from "@cucumber/cucumber"
import type { InviteWorld } from "../support/world"

When("I request {string}", async function (this: InviteWorld, path: string) {
  await this.get(path)
})

// The body is written inline in the feature, e.g. {"pool":"cold_tank"}.
When(
  /^I send "([^"]+)" with (\{.*\})$/,
  async function (this: InviteWorld, path: string, body: string) {
    await this.post(path, JSON.parse(body))
  }
)

// Without a Proxmox host or storage agent in the test run, a let-through request ends in a 503
// or similar; what matters here is that auth did not turn it away.
Then("the response status is not 401 or 403", function (this: InviteWorld) {
  assert.ok(
    this.res.status !== 401 && this.res.status !== 403,
    `expected the request to get past auth, got ${this.res.status}`
  )
})
