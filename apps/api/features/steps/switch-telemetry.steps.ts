import assert from "node:assert/strict"
import { Given, Then, When } from "@cucumber/cucumber"
import { readSwitchPoll, type SwitchPoll, type SwitchReading } from "../../../../deploy/host/sg300"
import {
  type LiveFrame,
  type PortRate,
  switchPortRates,
} from "../../../web/components/proxmox/live"
import fullPoll from "../fixtures/sg300-full-poll.json"

type SwitchWorld = {
  polls: SwitchPoll[]
  reading: SwitchReading | null
  frames: LiveFrame[]
  rates: PortRate[]
}

const POLL_GAP_MS = 15_000

function counterText(port: string, inOctets: number, errors = ""): string {
  return [
    "      Port       InUcastPkts  InMcastPkts  InBcastPkts    InOctets   ",
    "---------------- ------------ ------------ ------------ ------------ ",
    `      ${port}          100          10           1       ${inOctets}   `,
    "",
    "      Port       OutUcastPkts OutMcastPkts OutBcastPkts  OutOctets   ",
    "---------------- ------------ ------------ ------------ ------------ ",
    `      ${port}          200          20           2       5000   `,
    "",
    errors,
  ].join("\n")
}

function port(world: SwitchWorld, name: string) {
  const found = world.reading?.ports.find((p) => p.port === name)
  assert.ok(found, `no port ${name} in ${JSON.stringify(world.reading?.ports.map((p) => p.port))}`)
  return found
}

function inOctets(poll: SwitchPoll, name: string): number {
  const row = poll.out[`show interfaces counters ${name}`]
    .split("\n")
    .find((l) => l.trim().startsWith(name))
  return Number(row?.trim().split(/\s+/)[4])
}

Given("the switch answered a full poll", function (this: SwitchWorld) {
  this.polls = [structuredClone(fullPoll)]
})

Given(
  "{int} seconds later it answered with port {word}'s counters only, {int} bytes in later",
  function (this: SwitchWorld, seconds: number, name: string, more: number) {
    this.polls ??= []
    const base = this.polls[0] ?? fullPoll
    this.polls.push({
      ts: base.ts + seconds * 1000,
      out: { [`show interfaces counters ${name}`]: counterText(name, inOctets(base, name) + more) },
    })
  }
)

Given(
  "port {word}'s counters show {int} FCS errors and {int} symbol errors",
  function (this: SwitchWorld, name: string, fcs: number, symbol: number) {
    const key = `show interfaces counters ${name}`
    this.polls[0].out[key] = this.polls[0].out[key]
      .replace("FCS Errors: 0", `FCS Errors: ${fcs}`)
      .replace("Symbol Errors: 0", `Symbol Errors: ${symbol}`)
  }
)

When(/^the host agent reads (?:it|both polls)$/, function (this: SwitchWorld) {
  this.reading = this.polls.reduce<SwitchReading | null>(readSwitchPoll, null)
})

Then(
  "the switch is an {string} named {string} on firmware {string}",
  function (this: SwitchWorld, model: string, name: string, firmware: string) {
    assert.equal(this.reading?.model, model)
    assert.equal(this.reading?.name, name)
    assert.equal(this.reading?.firmware, firmware)
  }
)

Then("it has been up for {int} seconds", function (this: SwitchWorld, seconds: number) {
  assert.equal(this.reading?.uptimeSeconds, seconds)
})

Then("its CPU was {int}% over the last minute", function (this: SwitchWorld, percent: number) {
  assert.equal(this.reading?.cpu?.oneMinute, percent)
})

Then(
  "it has {int} ports, of which {word} and {word} have a link",
  function (this: SwitchWorld, count: number, a: string, b: string) {
    assert.equal(this.reading?.ports.length, count)
    const linked = this.reading?.ports.filter((p) => p.up).map((p) => p.port)
    assert.deepEqual(linked, [a, b])
  }
)

Then(
  "port {word} is linked at {int} Mb\\/s, full duplex",
  function (this: SwitchWorld, name: string, speed: number) {
    const p = port(this, name)
    assert.equal(p.up, true)
    assert.equal(p.speedMbps, speed)
    assert.equal(p.duplex, "full")
  }
)

Then("port {word} has no link and no counters", function (this: SwitchWorld, name: string) {
  const p = port(this, name)
  assert.equal(p.up, false)
  assert.equal(p.speedMbps, null)
  assert.equal(p.counters, null)
})

Then(
  "port {word} has received {int} bytes and sent {int} bytes, with {int} errors",
  function (this: SwitchWorld, name: string, received: number, sent: number, errors: number) {
    const c = port(this, name).counters
    assert.equal(c?.inOctets, received)
    assert.equal(c?.outOctets, sent)
    assert.equal(c?.errors, errors)
  }
)

Then("port {word} has received {int} bytes", function (this: SwitchWorld, name: string, n: number) {
  assert.equal(port(this, name).counters?.inOctets, n)
})

Then("port {word} has {int} errors", function (this: SwitchWorld, name: string, n: number) {
  assert.equal(port(this, name).counters?.errors, n)
})

Then("the switch reading is from the second poll", function (this: SwitchWorld) {
  assert.equal(this.reading?.ts, this.polls[1].ts)
  assert.equal(port(this, "gi13").counters?.ts, this.polls[1].ts)
})

Then("there is no switch reading yet", function (this: SwitchWorld) {
  assert.equal(this.reading, null)
})

/** Frames every 2 s from the first poll to just past the second, each carrying the newest poll. */
function framesBetween(first: SwitchReading, second: SwitchReading): LiveFrame[] {
  const frames: LiveFrame[] = []
  for (let ts = first.ts; ts <= second.ts + 4000; ts += 2000) {
    frames.push({
      t: "host",
      ts,
      node: { cpu: 0, mem: 0, maxmem: 0, uptimeSeconds: 0 },
      guests: [],
      ups: null,
      switch: ts < second.ts ? first : second,
    })
  }
  return frames
}

function withCounters(name: string, at: number, inOctets: number, outOctets: number) {
  const poll: SwitchPoll = {
    ts: at,
    out: {
      "show interfaces status": fullPoll.out["show interfaces status"],
      [`show interfaces counters ${name}`]: counterText(name, inOctets).replace(
        "5000",
        String(outOctets)
      ),
    },
  }
  const reading = readSwitchPoll(null, poll)
  assert.ok(reading)
  return reading
}

Given(
  "host frames every 2 seconds, carrying switch polls 15 seconds apart",
  function (this: SwitchWorld) {
    this.frames = []
  }
)

Given(
  "port {word} received {int} bytes and sent {int} bytes between the polls",
  function (this: SwitchWorld, name: string, received: number, sent: number) {
    const first = withCounters(name, 1_000_000, 1_000_000, 1_000_000)
    const second = withCounters(
      name,
      1_000_000 + POLL_GAP_MS,
      1_000_000 + received,
      1_000_000 + sent
    )
    this.frames = framesBetween(first, second)
  }
)

Given(
  "port {word}'s received bytes went from {int} down to {int} between the polls",
  function (this: SwitchWorld, name: string, before: number, after: number) {
    const first = withCounters(name, 1_000_000, before, 5000)
    const second = withCounters(name, 1_000_000 + POLL_GAP_MS, after, 5000)
    this.frames = framesBetween(first, second)
  }
)

When(
  "the dashboard works out port {word}'s throughput",
  function (this: SwitchWorld, name: string) {
    this.rates = switchPortRates(this.frames, name)
  }
)

Then(
  "it has one reading: {int} bytes a second in and {int} out",
  function (this: SwitchWorld, inBps: number, outBps: number) {
    assert.equal(this.rates.length, 1, JSON.stringify(this.rates))
    assert.equal(this.rates[0].inBps, inBps)
    assert.equal(this.rates[0].outBps, outBps)
  }
)
