"use client"

import Image from "next/image"
import type { ReactNode } from "react"
import { NetworkTopology } from "@/components/ui/network-topology"
import { useGoodRagWithin } from "@/lib/use-good-rag-within"
import {
  DOKU_TOPOLOGY_EDGES,
  DOKU_TOPOLOGY_GROUPS,
  DOKU_TOPOLOGY_NODES,
  DOKU_TOPOLOGY_VIEWBOX,
} from "../_data/doku-topology"
import { ArticleSheet } from "../components/ArticleSheet"
import { RaggedBlock } from "../components/RaggedBlock"
import { FooterSection } from "../sections/FooterSection"
import { HeaderSection } from "../sections/HeaderSection"

/*
 * The page fills its box: rows of words beside their pictures, and the decisions that have no
 * picture in a grid of short columns, so no line runs longer than a comfortable read.
 */
export default function DokuWriteupPage() {
  return (
    <div className="min-h-screen w-full">
      <HeaderSection />

      <ArticleSheet
        id="doku"
        back={{ href: "/#projects", label: "Back" }}
        byline="Martin / December 2026"
        title="Doku 道具: design notes on a self-hosted agent harness"
        art="ledger"
        wide
      >
        <Row
          media={
            <Shot
              src="/images/doku/desk-guard.webp"
              width={1300}
              height={900}
              alt="The Doku desktop client: the perpetual chat in the middle with a confirmation card for a delete, the sidebar on the left and the Echo task list on the right"
              caption="The desktop client holding a delete for confirmation. The policy engine suspended the tool call and renders the exact command line; nothing executes until I approve it. All screenshots use synthetic data."
            />
          }
        >
          <Prose>
            <p>
              Doku is a self-hosted agent harness, written in Rust. A daemon runs continuously in an
              LXC container on my Proxmox host, and I reach it from a native desktop client, a CLI,
              and an Android app that is still in progress. It keeps one conversation alive
              indefinitely, ingests my mail and bank exports, drives the house lights, delegates
              long jobs to worker sessions, and ships changes to its own code through CI. 道具 is{" "}
              <em>tō-kū</em> in Hokkien: tool, equipment. Doku was also my gamertag growing up.
            </p>
            <p>
              The threat model is an agent with shell access to my server, credentials for my
              accounts and push rights to its own repo, running unattended. Most of the decisions
              below bound what that agent can do, and make everything it did auditable after the
              fact. This page records each one and the reasoning behind it.
            </p>
          </Prose>
        </Row>

        <Row
          stickyWords
          media={
            <RaggedBlock>
              <figure>
                <NetworkTopology
                  nodes={DOKU_TOPOLOGY_NODES}
                  edges={DOKU_TOPOLOGY_EDGES}
                  groups={DOKU_TOPOLOGY_GROUPS}
                  width={DOKU_TOPOLOGY_VIEWBOX.width}
                  height={DOKU_TOPOLOGY_VIEWBOX.height}
                />
                <figcaption className="mt-3 font-mono text-sm leading-relaxed text-gc-faint">
                  Runtime topology. Boxes are isolation boundaries; solid traces with a travelling
                  pulse are live requests and tool calls, dashed traces are the deploy path.
                </figcaption>
              </figure>
            </RaggedBlock>
          }
        >
          <H2>Architecture</H2>
          <Prose>
            <p>
              All traffic terminates at one daemon, <code>dokud</code>. Clients connect over
              Tailscale to a single WebSocket endpoint. The daemon owns the event log, dispatches
              each turn to the engine (Claude Code), and every tool call the engine emits is
              evaluated by the policy engine before it reaches an account, the filesystem or a
              device. A push to <code>main</code> triggers the deploy, as it does for this site.
            </p>
          </Prose>
        </Row>

        <Decisions>
          <Decision title="Rust end to end, with a shared protocol crate">
            <p>
              The daemon, the <code>doku</code> CLI and the desktop client are all Rust, and all
              depend on one crate, <code>doku-link</code>, that defines the wire protocol. A change
              to a message type is type-checked on both ends at compile time, which matters when the
              client is the only way to reach the agent.
            </p>
            <p>
              The client started as an Electron shell. On a friend's advice I moved it to GPUI, a
              GPU-accelerated native UI framework in Rust, so the stack is one language from the
              daemon down to rendering. It follows this site's design rules: 8px corner radii, and
              transitions on a snap ease-out curve capped at 300ms.
            </p>
          </Decision>

          <Decision title="Event-sourced chat log in SQLite">
            <p>
              Each chat is an append-only event log in SQLite. Every event is committed before it
              takes effect: my messages, model output, each command with its output, each
              confirmation prompt and my answer. A model session is disposable working memory; the
              daemon discards it and starts a new one rather than letting the context window fill.
            </p>
            <p>
              That makes restarts cheap, which matters for a process that redeploys on every push.
              The database runs in WAL mode with <code>synchronous=FULL</code> on the SSD, not on
              the ZFS pool: a scrub stalls pool I/O for 20 to 35 seconds, and a log that fsyncs on
              every commit would stall with it.
            </p>
          </Decision>

          <Decision title="Perpetual chat and context rotation">
            <p>
              One chat is perpetual. It is Doku's home thread, where finished work reports back, and
              it never closes. When a session passes 150,000 tokens, or was started under a system
              prompt that has since changed, the next message starts a new session, seeded in order
              with:
            </p>
            <ul>
              <li>
                my standing instructions, verbatim. The model can append to that list, but only with
                text I wrote in the chat, and removals are accepted only from my own devices;
              </li>
              <li>
                week and day summaries, each written once by a small model with no tools and
                immutable afterwards, labelled as a record to verify against the log;
              </li>
              <li>the most recent turns from the log, verbatim.</li>
            </ul>
            <p>
              Day summaries older than two weeks are rolled up into weeks, so a fresh context covers
              most of a year instead of two months. For anything older, the model has keyword and
              date-range search over the full log, and is instructed to search before claiming it
              doesn't remember. No embeddings: keyword and date match how I actually query ("what
              did we say about the UPS last week"), and the results are deterministic.
            </p>
          </Decision>

          <Decision title="Claude Code as the engine, on a subscription">
            <p>
              Doku drives the actual Claude Code CLI, authenticated against my Claude subscription,
              instead of calling the API with a key. The subscription is a quota I already pay for,
              so a job costs a share of the weekly allowance, not per-token spend.
            </p>
            <p>
              Other models are reachable through API keys, talk-only: no tools are declared to them,
              and a tool call from one is rejected. Moving a chat to another engine discloses its
              history to another provider, so only I can do it, from one of my devices. Bank and
              mail content only ever goes to Claude on the subscription or to a zero-retention
              endpoint. API spend is stored as an integer count of picodollars, so sums never pick
              up floating-point drift, and a cost the provider didn't report is stored as unknown
              rather than estimated.
            </p>
          </Decision>

          <Decision title="Tailnet only">
            <p>
              Doku has no public address. <code>dokud</code> binds to its container's Tailscale IP
              and resolves each peer with <code>tailscale whois</code>; only devices logged in as me
              are accepted, and everything else gets a 403. <code>tailscaled</code> runs inside
              Doku's container, not on the host, so a tailnet device can reach Doku and nothing else
              on the LAN: not the Proxmox UI, not the file shares, not the other guests.
            </p>
            <p>
              It gets its own container rather than sharing this site's, because the site's
              container is internet-facing and restarts on every push to C-Net.
            </p>
          </Decision>

          <Decision title="Tool-call policy: allow, confirm, deny">
            <p>
              Every tool call is evaluated by a policy engine before it executes, and the verdict is
              logged. There are three outcomes:
            </p>
            <ul>
              <li>
                <strong>Allow:</strong> nearly everything, including <code>git push</code> to{" "}
                <code>main</code>, because Doku is meant to ship its own changes.
              </li>
              <li>
                <strong>Confirm:</strong> sending or posting anything other people can see, deletes,
                spending money, locks and alarms. The call is suspended and shown exactly as it
                would run.
              </li>
              <li>
                <strong>Deny:</strong> recursive deletes of system paths, formatting a disk,
                destroying a ZFS pool, rebooting a machine, force pushes, any access to Doku's own
                log, config or credentials, and answering its own prompts.
              </li>
            </ul>
            <p>
              Prompts are answered only from my devices, and only by a click. Voice input is
              attributed to me, but there is no speaker verification: anyone in the room, or the
              audio of a video, can trigger the wake word. So voice runs at reduced privilege: reads
              and lighting go through, anything else waits for a click, and voice can never answer a
              prompt.
            </p>
          </Decision>

          <Decision title="bubblewrap sandbox and a credential broker">
            <p>
              The policy engine parses a command's text, and the kernel resolves symlinks at
              execution. A model can create a symlink in <code>/tmp</code> that points into Doku's
              data directory, and an <code>rm</code> that reads as harmless lands there. Checking
              the filesystem during evaluation doesn't fix it: that is a time-of-check to
              time-of-use race.
            </p>
            <p>
              So the model and its tools run under bubblewrap. The root filesystem is bind-mounted
              read-only with the working directory as the writable mount, the data directory and the
              deploy runner are masked with tmpfs, and the sandbox gets its own PID and IPC
              namespaces and no <code>sudo</code>. Claude Code's own OAuth credentials never enter
              it: the daemon injects them into each outbound request. Secrets are also redacted from
              all output before it reaches the log or a screen.
            </p>
            <p>
              Tokens for my accounts sit with a separate broker that runs as its own Unix user,
              outside the sandbox, and authenticates callers by <code>SO_PEERCRED</code> on a Unix
              socket. The model requests an action and the broker performs it, so a hijacked turn
              has no credentials to exfiltrate.
            </p>
          </Decision>

          <Decision title="Per-turn capability tokens">
            <p>
              On the server, the model in any chat, the deploy job and a person at a shell are
              indistinguishable, and a chat ID in a request proves nothing. So each turn is issued a
              token of its own, passed to its tools in <code>DOKU_TURN_PASS</code> and valid only
              while that turn runs. A turn in one chat cannot schedule a wake, delegate a job or
              read in another, and a worker can only complete its own job.
            </p>
          </Decision>

          <Decision title="Workers and wakes">
            <p>
              Doku answers inline when it already knows, or can find out with one quick lookup.
              Anything that needs reading, searching, building, or more than a minute goes to a
              worker: a separate session that receives only a brief and a completion criterion. The
              worker returns an outcome and a summary, which are appended to the originating chat
              and wake Doku to process them.
            </p>
            <p>
              Wakes take the same path: scheduled reminders and deferred follow-ups. A due wake is
              queued in the chat like a message but never attributed to me; its text is tagged as
              the wake's own and can't become a standing instruction. Appending it to the log and
              marking it delivered happen in one transaction, so each wake is delivered exactly
              once.
            </p>
          </Decision>
        </Decisions>

        <Row
          media={
            <Shot
              src="/images/doku/desk-crucible.webp"
              width={1200}
              height={800}
              alt="The desktop client with the Echo pane on its Crucible tab, listing three items Doku filed for itself"
              caption="Crucible's own queue. Items Doku files for itself stay off mine."
            />
          }
        >
          <H2>Self-deploy with rollback</H2>
          <Prose>
            <p>
              A push to <code>main</code> runs on a self-hosted GitHub Actions runner inside Doku's
              container: <code>cargo fmt --check</code>, clippy with warnings denied, the full test
              suite including every feature file, and a release build, each step in a network-less
              bubblewrap box. systemd restarts <code>dokud</code> once no reply is streaming; if the
              new daemon fails its health check, the previous binary goes back.
            </p>
            <p>
              Two differences from this site. The site is stateless, so a restart is free; Doku may
              be mid-reply, so the deploy drains first. And a bad deploy takes down the tool I would
              use to fix it, so rollback is automatic and SSH into the container is the out-of-band
              recovery path.
            </p>
            <p>
              Changes to the policy engine, the tests that pin it, the sandbox or the deploy
              pipeline still need my approval before they install.
            </p>
          </Prose>

          <H2 spaced>Crucible: self-improvement behind a merge gate</H2>
          <Prose>
            <p>
              Crucible is a second perpetual chat scoped to Doku itself. It triages requests,
              dispatches implementation to workers on a separate dev container, gets an independent
              review, opens and merges pull requests, and monitors the deploy.
            </p>
            <p>
              It may merge on its own only after the full check passes and an independent, read-only
              reviewer approves that exact commit SHA. The daemon enforces the gate; it is not a
              prompt instruction. The check runs on the Proxmox host in a throwaway clone of a clean
              container with networking off: not on the dev container, where workers with root could
              tamper with it, and not on GitHub-hosted runners, where my spending limit is $0.
            </p>
            <p>
              Monitoring is push-based. Watchers in the daemon and the deploy pipeline detect
              symptoms and file one deduplicated item on Crucible's queue, waking it only for urgent
              ones. The model runs on events or when I write to it, never on a timer.
            </p>
          </Prose>
        </Row>

        <Row
          media={
            <Shot
              src="/images/doku/desk-lights.webp"
              width={1300}
              height={900}
              alt="The Lights page of the desktop client: a map of five hexagonal Nanoleaf panels and a colour picker"
              caption="The Lights page, in another of the client's themes."
            />
          }
        >
          <H2>Local device control, no Home Assistant</H2>
          <Prose>
            <p>
              The original plan ran the house through Home Assistant, which needs a VM, which needs
              SVM enabled in the BIOS of a headless box. Both device families expose local APIs, so
              the daemon talks to them directly: the Kasa switches over TP-Link's KLAP v2 protocol
              (a mutual SHA-256 handshake, then an AES-128 session), the Nanoleaf panels over their
              HTTP API, with frame streaming over UDP. Each command is one request and response,
              with no bridge process or persistent connection.
            </p>
            <p>
              Light changes run without confirmation. Kasa plugs require it, because a plug can
              power a heater or a computer. Routines, sun-tracking schedules and in-flight fades are
              persisted to disk with atomic writes, so a restart (every push to <code>main</code> is
              one) resumes them where they were.
            </p>
          </Prose>
        </Row>

        <Row
          stickyWords
          media={
            <RaggedBlock className="grid gap-6 sm:grid-cols-2">
              <Shot
                src="/images/doku/money-spending.webp"
                width={1674}
                height={2000}
                alt="Spending: thirteen months of bars against a usual month, needs and wants, and each category against its typical by now"
                caption="Spending, each category against its typical value at this point in the month."
                small
              />
              <Shot
                src="/images/doku/money-transactions.webp"
                width={1504}
                height={2000}
                alt="Transactions: a list with a wrong category opened to fix it and make the fix a rule"
                caption="Transactions. A corrected classification can be saved as a rule that runs before the model."
                small
              />
              <Shot
                src="/images/doku/money-groups.webp"
                width={1746}
                height={2000}
                alt="Groups: shared expenses with friends and who owes what"
                caption="Groups, for splitting with friends. They never see it; I enter everything."
                small
              />
              <Shot
                src="/images/doku/money-save.webp"
                width={1594}
                height={2000}
                alt="Save: take-home pay worked out from salary and tax, essentials, a suggested amount to save and registered room"
                caption="Save: take-home pay, essentials, and where the saving goes next. Seeded, synthetic numbers."
                small
              />
            </RaggedBlock>
          }
        >
          <H2>Finance: file ingest, no write path to the bank</H2>
          <Prose>
            <p>
              Neither of my banks offers a personal API, and Canadian open banking isn't live yet.
              The routes that do exist either hand full credentials to an aggregator or use an
              unofficial API whose session has full account authority. So data comes in as exports I
              download myself, CSV, QFX or OFX, parsed by Doku's own reader. It is the only route
              that is read-only by construction and breaks no bank's terms. Doku can't move money,
              because it holds nothing that could.
            </p>
            <p>
              Imports are idempotent, and each file is one batch that a single undo reverts. User
              rules run first; the model categorises the rest, seeing only the merchant string,
              amount, direction and date. A correction saved as a rule persists.
            </p>
          </Prose>
        </Row>

        <Row
          media={
            <Shot
              src="/images/doku/desk-voice.webp"
              width={2728}
              height={1104}
              alt="Seven states of the composer during voice input: idle, wake word heard, capturing, a pause, sending, speaking, and no match"
              caption="Composer states during voice input: idle, wake word detected, capturing, end-of-utterance pause, sending, speaking, and no match."
            />
          }
        >
          <H2>Voice, reply-only</H2>
          <Prose>
            <p>
              Wake-word detection, speech-to-text and text-to-speech all run locally in the desktop
              client; the server never builds the speech stack. It speaks only in response to
              speech. Anything Doku raises unprompted, a finished job, a failed deploy, a due wake,
              arrives as a notification in the clients instead.
            </p>
          </Prose>
        </Row>

        <Decisions>
          <Decision title="Gherkin specs first">
            <p>
              Behaviour is specified as Gherkin feature files before the implementation exists, and
              run with the <code>cucumber</code> crate on every deploy: end to end against a real
              daemon over its WebSocket protocol with a scripted stand-in engine, and against the
              policy engine for which commands are allowed, confirmed or denied. The client
              screenshots on this page were taken against that stand-in, which is why the chats and
              lights in them are synthetic.
            </p>
          </Decision>

          <Decision title="Known gaps">
            <p>
              The Android app is still a shell, so prompts and notifications only reach me at a
              desktop or a terminal. Claude Code's built-in shell tool returns output to the model
              before Doku sees it, so redaction protects the log and the screen but not the model's
              context; the broker closes that, one account at a time. Context seeding is still by
              recency; selecting by topic is not built yet.
            </p>
          </Decision>
        </Decisions>
      </ArticleSheet>

      <FooterSection />
    </div>
  )
}

type RowProps = {
  /** The picture or diagram beside the words. */
  media: ReactNode
  /** Keep the words in view while a tall picture scrolls past them. */
  stickyWords?: boolean
  children: ReactNode
}

/* Words on the left at a reading width, their picture filling the rest of the row. */
function Row({ media, stickyWords = false, children }: Readonly<RowProps>) {
  return (
    <section className="mt-16 grid items-start gap-10 first:mt-0 lg:mt-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
      <div className={stickyWords ? "lg:sticky lg:top-10" : undefined}>{children}</div>
      <div className={stickyWords ? undefined : "lg:sticky lg:top-10"}>{media}</div>
    </section>
  )
}

/* The decisions with no picture: short columns under a rule, two or three to a row. */
function Decisions({ children }: { children: ReactNode }) {
  return (
    <div className="mt-16 grid items-start gap-x-14 gap-y-14 md:grid-cols-2 lg:mt-24 2xl:grid-cols-3">
      {children}
    </div>
  )
}

function Decision({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-gc-ink pt-6">
      <H2>{title}</H2>
      <Prose>{children}</Prose>
    </section>
  )
}

function Prose({ children }: { children: ReactNode }) {
  const ref = useGoodRagWithin<HTMLDivElement>()
  return (
    <div
      ref={ref}
      className="space-y-6 text-pretty font-satoshi text-lg leading-relaxed text-gc-ink-soft [&_em]:text-gc-ink [&_em]:not-italic [&_em]:font-medium [&_strong]:font-semibold [&_strong]:text-gc-ink [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-2 [&_li]:text-gc-ink-soft [&_code]:font-mono [&_code]:text-sm [&_code]:bg-gc-surface [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded"
    >
      {children}
    </div>
  )
}

function H2({ spaced = false, children }: { spaced?: boolean; children: ReactNode }) {
  return (
    <h2
      className={`mb-5 font-satoshi text-2xl font-bold tracking-tight text-gc-ink md:text-3xl ${spaced ? "mt-14" : ""}`}
    >
      {children}
    </h2>
  )
}

type ShotProps = {
  src: string
  width: number
  height: number
  alt: string
  caption: string
  /** one of several in a grid, so a smaller file is enough */
  small?: boolean
}

function Shot({ src, width, height, alt, caption, small = false }: Readonly<ShotProps>) {
  return (
    <RaggedBlock>
      <figure>
        {/* opens at full size, since the pictures are smaller than the screens they show */}
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-lg outline-none transition-shadow duration-150 ease-snap hover:shadow-[0_0_0_3px_var(--color-gc-surface-hover)] focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]"
        >
          <Image
            src={src}
            width={width}
            height={height}
            alt={alt}
            sizes={small ? "(min-width: 1024px) 520px, 100vw" : "(min-width: 1024px) 1040px, 100vw"}
            className="h-auto w-full rounded-lg border border-gc-surface-hover"
          />
        </a>
        <figcaption className="mt-3 font-mono text-sm leading-relaxed text-gc-faint">
          {caption}
        </figcaption>
      </figure>
    </RaggedBlock>
  )
}
