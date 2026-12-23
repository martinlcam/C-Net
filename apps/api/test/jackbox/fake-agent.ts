import {
  type AgentState,
  buildReply,
  JACKBOX_CMD_CHANNEL,
  JACKBOX_REPLY_CHANNEL,
  type JackboxCommand,
  parseCommand,
  SeenIds,
} from "@cnet/core/jackbox/protocol"
import { Redis } from "ioredis"

/*
 * A stand-in for the launch agent on the Nitro (plan 9), for tests and `bun run jackbox:dev`.
 * It checks every command as the real agent must (signature, window, seen ids), walks the
 * states a real start and stop go through with short delays, and publishes a signed status on
 * every change and every heartbeat. No VM, no Selkies.
 */

export type FakeAgentOptions = {
  redisUrl: string
  secret: string
  heartbeatMs?: number
  /** How long starting, stopping and resetting each last. */
  stepMs?: number
}

export class FakeAgent {
  state: AgentState = "idle"
  sid: string | null = null
  pack: string | null = null
  /** The Selkies page count it reports; tests set it. */
  pages = 0
  err: string | null = null
  /** Every command that passed the checks, in order. */
  readonly received: JackboxCommand[] = []
  /** Every message refused, with the reason. */
  readonly refused: string[] = []

  private readonly sub: Redis
  private readonly pub: Redis
  private readonly seen = new SeenIds()
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private timers = new Set<ReturnType<typeof setTimeout>>()
  private replies = 0

  constructor(private readonly options: FakeAgentOptions) {
    // The real agent's ACL user cannot run INFO, hence no ready check.
    this.sub = new Redis(options.redisUrl, { enableReadyCheck: false })
    this.pub = new Redis(options.redisUrl, { enableReadyCheck: false })
  }

  async start(): Promise<void> {
    this.sub.on("message", (_channel, raw: string) => this.onCommand(raw))
    await this.sub.subscribe(JACKBOX_CMD_CHANNEL)
    await this.report()
    this.heartbeat = setInterval(() => void this.report(), this.options.heartbeatMs ?? 10_000)
  }

  async close(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat)
    for (const t of this.timers) clearTimeout(t)
    await this.sub.quit().catch(() => {})
    await this.pub.quit().catch(() => {})
  }

  /** Publish a signed status now. */
  async report(): Promise<void> {
    this.replies += 1
    const reply = buildReply(this.options.secret, {
      id: `fake-${Date.now()}-${this.replies}`,
      ts: Date.now(),
      sid: this.sid,
      state: this.state,
      pack: this.pack,
      pages: this.pages,
      err: this.err,
    })
    await this.pub.publish(JACKBOX_REPLY_CHANNEL, JSON.stringify(reply))
  }

  /** Feed a raw message as if it came from Redis (replay tests). */
  onCommand(raw: string): void {
    const checked = parseCommand(raw, this.options.secret)
    if (!checked.ok) {
      this.refused.push(checked.reason)
      return
    }
    if (!this.seen.accept(checked.value.id)) {
      this.refused.push("replayed id")
      return
    }
    const cmd = checked.value
    this.received.push(cmd)
    switch (cmd.cmd) {
      case "start":
        this.begin(cmd.sid ?? null, cmd.pack ?? null)
        break
      case "restart":
        this.end(() => this.begin(cmd.sid ?? null, cmd.pack ?? null))
        break
      case "stop":
        this.end()
        break
      case "trim":
        this.pages = Math.min(this.pages, cmd.n ?? this.pages)
        void this.report()
        break
      case "recheck":
        break
    }
  }

  private later(fn: () => void): void {
    const t = setTimeout(() => {
      this.timers.delete(t)
      fn()
    }, this.options.stepMs ?? 300)
    this.timers.add(t)
  }

  private set(state: AgentState): void {
    this.state = state
    void this.report()
  }

  private begin(sid: string | null, pack: string | null): void {
    this.sid = sid
    this.pack = pack
    this.err = null
    this.set("starting")
    this.later(() => this.set("running"))
  }

  private end(then?: () => void): void {
    this.set("stopping")
    this.later(() => {
      this.pages = 0
      this.set("resetting")
      this.later(() => {
        this.sid = null
        this.pack = null
        this.set("idle")
        then?.()
      })
    })
  }
}
