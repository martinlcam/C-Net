import assert from "node:assert/strict"
import { Given, Then, When } from "@cucumber/cucumber"
import { type ExecResult, exec, within } from "../../../bayd/src/exec"
import { noReplyMessage } from "../../src/lib/bay-command-client"

type CommandWorld = {
  work?: Promise<ExecResult>
  answer?: ExecResult | null
  took?: number
  message?: string
}

// The running interpreter stands in for zpool: it sleeps, then prints.
const slowCommand = (ms: number, prints: string): [string, string[]] => [
  process.execPath,
  ["-e", `setTimeout(() => console.log(${JSON.stringify(prints)}), ${ms})`],
]

let command: [string, string[]]

Given(
  "a host command that takes {int} ms and prints {string}",
  function (this: CommandWorld, ms: number, prints: string) {
    command = slowCommand(ms, prints)
  }
)

When("the agent waits up to {int} ms for it", async function (this: CommandWorld, ms: number) {
  this.work = exec(command[0], command[1], 10_000)
  this.answer = await within(this.work, ms)
})

When("the agent gives it {int} ms to finish", async function (this: CommandWorld, ms: number) {
  const started = Date.now()
  this.answer = await exec(command[0], command[1], ms)
  this.took = Date.now() - started
})

Then("the agent has the result {string}", function (this: CommandWorld, output: string) {
  assert.deepEqual(this.answer, { ok: true, out: output, timedOut: false })
})

Then("the agent reports it as still applying", function (this: CommandWorld) {
  assert.equal(this.answer, null)
})

Then(
  "the command goes on to finish with {string}",
  async function (this: CommandWorld, output: string) {
    assert.deepEqual(await this.work, { ok: true, out: output, timedOut: false })
  }
)

Then("the agent is told it timed out within {int} ms", function (this: CommandWorld, ms: number) {
  assert.equal(this.answer?.timedOut, true)
  assert.equal(this.answer?.ok, false)
  assert.ok((this.took ?? Infinity) < ms, `took ${this.took} ms`)
})

When(
  /^no reply comes from an agent that (is still reporting|has stopped reporting)$/,
  function (this: CommandWorld, state: string) {
    this.message = noReplyMessage(state === "is still reporting")
  }
)

Then(
  /^the message says the (?:agent is|command) "([^"]*)"$/,
  function (this: CommandWorld, phrase: string) {
    assert.ok(this.message?.includes(phrase), this.message)
  }
)
