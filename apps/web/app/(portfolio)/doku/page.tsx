"use client"

import Image from "next/image"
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

export default function DokuWriteupPage() {
  return (
    <div className="min-h-screen w-full">
      <HeaderSection />

      <ArticleSheet
        id="doku"
        back={{ href: "/#projects", label: "Back" }}
        byline="Martin / December 2026"
        title="Doku 道具: my always-on agent, and why it is built the way it is"
        art="ledger"
      >
        <Prose>
          <p>
            Doku is my own agent harness. It runs all the time on the Proxmox box in my room, and I
            talk to it from a native desktop app, from the terminal, and soon from my phone. It
            keeps one conversation going forever, reads my mail and my bank exports, runs the
            lights, hands longer work to workers, and improves and deploys its own code. 道具 is{" "}
            <em>tō-kū</em> in Hokkien: tool, equipment. Doku was also my gamertag growing up.
          </p>
          <p>
            An agent that can run commands on my server, read my accounts and push to its own repo
            is only worth having if I can trust what it does when I'm not watching. Nearly every
            decision below comes back to that. This is the list of those decisions and the reason
            for each, so I can find them again later.
          </p>

          <Shot
            src="/images/doku/desk-guard.webp"
            width={1300}
            height={900}
            alt="The Doku desk app: the perpetual chat in the middle with a card asking whether to run a delete, the sidebar on the left and the Echo to-do list on the right"
            caption="The desk, asking before a delete. The guard held the command and shows it exactly as it would run; nothing happens until I click. Every picture here uses made-up data."
          />

          <H2>The shape of it</H2>
          <p>
            Everything goes through one daemon, <code>dokud</code>. My devices reach it over
            Tailscale and nothing else. It owns the log, hands each turn to the engine (Claude
            Code), and every tool call the engine makes passes the guard before it touches an
            account, a file or a light. A push to <code>main</code> deploys it, the same way this
            site deploys.
          </p>
        </Prose>

        <div className="my-8">
          <NetworkTopology
            nodes={DOKU_TOPOLOGY_NODES}
            edges={DOKU_TOPOLOGY_EDGES}
            groups={DOKU_TOPOLOGY_GROUPS}
            width={DOKU_TOPOLOGY_VIEWBOX.width}
            height={DOKU_TOPOLOGY_VIEWBOX.height}
          />
        </div>

        <Prose>
          <p className="-mt-4 mb-6 font-mono text-sm text-gc-faint">
            Doku as it runs. Boxes are infrastructure boundaries; solid traces with a travelling
            pulse are live requests and tool calls, dashed static traces are the deploy.
          </p>

          <H2>One daemon, in Rust, with native clients</H2>
          <p>
            The daemon, the <code>doku</code> command and the desktop app are all Rust, and they
            share the crate that defines the protocol between them. A change to a message is checked
            by the compiler on both ends, which matters when the thing on the other end is the only
            way I can reach my agent.
          </p>
          <p>
            The desktop app was first planned as an Electron shell. I dropped that for GPUI, a
            native Rust UI toolkit, on a friend's advice, which puts the whole thing in one
            language, from the daemon to the pixels. It follows the same look rules as this site,
            8px corners and motion that says something, on a snap curve and never longer than 300ms.
          </p>

          <H2>The log is the chat</H2>
          <p>
            Every chat is an append-only event log in SQLite. Nothing happens that isn't written
            there first: my messages, Doku's replies, every command and its output, every question
            the guard asked and how I answered. A model session is only working memory, and Doku
            throws it away and starts a fresh one rather than letting it fill up.
          </p>
          <p>
            That makes restarts boring, which is what I want from something that redeploys itself as
            often as Doku does. The log lives on the SSD with full syncing on, not on the ZFS pool,
            because the pool stalls for 20 to 35 seconds during a scrub and a log that waits on
            every write would stall with it.
          </p>

          <H2>A chat that never ends</H2>
          <p>
            One chat is the perpetual chat. It is where Doku lives and where finished work comes
            back to, and it never ends. When a session passes 150,000 tokens, or was started under
            instructions that have since changed, the next message starts a fresh session. That
            session is handed, in order:
          </p>
          <ul>
            <li>
              my standing instructions, word for word. The model may add to that list, but only with
              words I wrote in the chat, and only my own devices can take one off;
            </li>
            <li>
              summaries of earlier weeks and days, written once by a small model with no tools and
              never changed after, labelled as a record to check against the log;
            </li>
            <li>the most recent conversation from the log, word for word.</li>
          </ul>
          <p>
            Old days roll up into weeks once they are more than two weeks past, so a fresh session
            covers most of a year instead of two months. To look further back, the model searches
            the whole log by words and by date, and it is told to search before it says it doesn't
            remember. I decided against embeddings: keyword and date are how I actually ask ("what
            did we say about the UPS last week"), and they give the same answer every time.
          </p>

          <H2>Claude Code as the engine, on my plan</H2>
          <p>
            Doku drives the real Claude Code CLI, signed in to my Claude plan, rather than calling
            an API with a key. The plan is a quota I already pay for, so cost is a question of how
            much of the week's allowance a job uses, not dollars per token.
          </p>
          <p>
            Other models sit beside it, reached by API key, and they can only talk: they are offered
            no tools, and a tool call from one would be refused. Moving a chat to another engine
            hands what was said in it to another company, so only I can do that, from one of my own
            devices. Bank and mail content only ever goes to the plan's Claude or to a
            zero-retention route. What each key costs is counted exactly, in whole millionths of a
            millionth of a dollar, so no sum drifts, and a cost nobody reported is shown as not
            known rather than guessed.
          </p>

          <H2>Tailscale only</H2>
          <p>
            Doku has no public address at all. The daemon listens on its container's Tailscale
            address, and only devices signed in to the tailnet as me get past the door; anything
            else gets a 403. Tailscale runs inside Doku's own container, not on the host, so a
            device on the tailnet can reach Doku and nothing else in the house: not Proxmox, not the
            file shares, not the other guests.
          </p>
          <p>
            It also gets its own container rather than living next to this site, because the site's
            container is on the public internet and restarts on every push to C-Net.
          </p>

          <H2>A guard in front of every tool call</H2>
          <p>
            Every tool call is put to the guard before it runs, and what the guard decided goes in
            the log. There are three answers:
          </p>
          <ul>
            <li>
              <strong>Runs without asking:</strong> nearly everything, including pushing to{" "}
              <code>main</code>, because I want Doku to improve and deploy itself.
            </li>
            <li>
              <strong>Asks first:</strong> sending or posting where other people can see, deleting,
              spending money, and locks and alarms. The call is held and shown exactly as it would
              run.
            </li>
            <li>
              <strong>Never runs:</strong> wiping a system folder, formatting a disk, destroying a
              storage pool, restarting a machine, a forced push, anything that reaches into Doku's
              own log, settings or credentials, and answering its own questions.
            </li>
          </ul>
          <p>
            Only my devices can answer a question, and only with a click. A message said aloud to
            the desk is sent as mine, but nothing checks whose voice it was: anyone in the room, or
            a video playing on the speakers, can say "Doku". So a spoken message doesn't carry my
            full say. It can still read things and run the lights, but anything else waits for a
            click, and a spoken message never answers a question.
          </p>

          <H2>The box, because commands lie</H2>
          <p>
            The guard reads a command's words, and the kernel follows links. A model can make a link
            in <code>/tmp</code> that points at Doku's data folder, so a delete that reads as
            harmless lands somewhere else. Checking the disk while judging doesn't help either:
            whatever the guard looked at can change before the command runs.
          </p>
          <p>
            So the model and its tools run inside a bubblewrap sandbox. The machine is read-only to
            them apart from the work folder, the data folder and the deploy runner are hidden, and
            they can't see other processes or use <code>sudo</code>. Claude Code's own login is
            never inside the box at all: the daemon adds it to each request on the way out. Secrets
            are also scrubbed from everything before it reaches the log or a screen.
          </p>
          <p>
            Tokens for my accounts live with a separate broker, as a user of its own, outside the
            box. The model asks for an action and the broker carries it out, so a hijacked turn has
            nothing to steal.
          </p>

          <H2>Knowing who is asking</H2>
          <p>
            On the server, the model in any chat, the deploy and a person at a shell all look alike,
            and a chat id in a request proves nothing. So each turn gets a pass of its own, good
            while that turn runs. Doku in one chat can't set a wake, hand over a job or read in
            another, and a worker can only finish its own job.
          </p>

          <H2>Workers, so Doku stays free to talk</H2>
          <p>
            Doku answers what it knows or can find with one quick look. Anything that takes reading,
            searching, building or more than a minute goes to a worker: a chat of its own, given
            only a brief and a line saying when it is done. The worker reports back with an outcome
            and a summary, which lands in the chat the job came from and wakes Doku to read it.
          </p>
          <p>
            Wakes work the same way: "remind me", or "look at this again later". When one comes due
            it is put in the chat and answered like a message, but it is never taken for me writing.
            Its words are marked as the wake's own and can't become a standing instruction. Putting
            it in the log and marking it delivered are one step, so a wake is delivered exactly
            once.
          </p>

          <H2>It deploys itself</H2>
          <p>
            A push to <code>main</code> runs a job on a self-hosted runner inside Doku's container:
            format check, lint, every feature file, a release build, then a restart once no reply is
            being written. If the new daemon doesn't answer, the previous one is put back.
          </p>
          <p>
            Two things differ from this site. The site is stateless, so restarting it is free; Doku
            might be halfway through a reply, so the deploy waits for it. And if a bad deploy breaks
            Doku, Doku can't be used to fix it, so the rollback is automatic, and SSH into the
            container is always the way back.
          </p>
          <p>
            A change to the guard itself, the tests that pin it down, the sandbox or the deploy
            still asks me before it installs.
          </p>

          <H2>Crucible: a second chat that improves Doku</H2>

          <Shot
            src="/images/doku/desk-crucible.webp"
            width={1200}
            height={800}
            alt="The desk with the Echo pane on its Crucible tab, listing three items Doku filed for itself"
            caption="Crucible keeps its own list. Work Doku files for itself stays off mine."
          />

          <p>
            Crucible is a second perpetual chat whose whole job is Doku. It takes requests, hands
            the coding to workers on a separate dev container, gets an independent review, opens and
            merges pull requests, and watches the deploy.
          </p>
          <p>
            It may merge on its own once the full check has passed and an independent, read-only
            reviewer has approved that exact commit. That rule is enforced by the daemon, not by
            asking the model nicely. The check runs on the Proxmox host in a throwaway clone of a
            clean container with no network, not on the dev box, where workers with root could rig
            it, and not on GitHub Actions, where my spending limit is $0.
          </p>
          <p>
            Monitoring is push, not polling. Small watchers in the daemon and the deploy notice
            symptoms and file one deduplicated item on Crucible's list, and wake it only for urgent
            ones. The model runs when something happened or when I wrote to it, never on a timer.
          </p>

          <H2>Lights, directly</H2>

          <Shot
            src="/images/doku/desk-lights.webp"
            width={1300}
            height={900}
            alt="The Lights page of the desk: a map of five hexagonal Nanoleaf panels and a colour picker"
            caption="The Lights page, in another of the desk's looks."
          />

          <p>
            The first plan ran the house through Home Assistant. It wanted a VM, and the VM wanted a
            BIOS change on a box with no keyboard or screen. The Kasa switches and the Nanoleaf
            panels both speak on the local network, so Doku talks to them directly instead: one
            request and its answer, nothing running in the background.
          </p>
          <p>
            Lights change without asking. A Kasa plug asks, because a plug can feed a heater or a
            computer. Routines and sun-following schedules survive restarts, and a fade keeps going
            through a deploy.
          </p>

          <H2>Money, read-only by construction</H2>
          <p>
            Neither of my banks has a personal API, and open banking in Canada isn't live yet. The
            routes that do exist hand my whole login to an aggregator, or go through an unofficial
            API whose session can do everything. So money comes in the boring way: exports I
            download myself, which Doku reads. That is the only route that is read-only by
            construction and breaks no bank's terms. Doku can't move a cent, because it holds
            nothing that could.
          </p>
          <p>
            The model names and sorts each transaction, and a rule I make runs before it, so a fix
            sticks.
          </p>
        </Prose>

        <RaggedBlock className="my-10 grid gap-6 md:grid-cols-2">
          <Shot
            src="/images/doku/money-spending.webp"
            width={1674}
            height={2000}
            alt="Spending: thirteen months of bars against a usual month, needs and wants, and each category against its typical by now"
            caption="Spending, each category against what is typical by this day of the month."
            tight
          />
          <Shot
            src="/images/doku/money-transactions.webp"
            width={1504}
            height={2000}
            alt="Transactions: a list with a wrong category opened to fix it and make the fix a rule"
            caption="Transactions. Fixing the model's guess can become a rule that runs before it."
            tight
          />
          <Shot
            src="/images/doku/money-groups.webp"
            width={1746}
            height={2000}
            alt="Groups: shared expenses with friends and who owes what"
            caption="Groups, for splitting with friends. They never see it; I enter everything."
            tight
          />
          <Shot
            src="/images/doku/money-save.webp"
            width={1594}
            height={2000}
            alt="Save: take-home pay worked out from salary and tax, essentials, a suggested amount to save and registered room"
            caption="Save: take-home pay, essentials, and where the saving goes next. Seeded, synthetic numbers."
            tight
          />
        </RaggedBlock>

        <Prose>
          <H2>It never speaks first</H2>
          <p>
            The desk listens for its name, turns speech into text, and answers aloud in its own
            voice, all on the desk itself. It only ever talks in reply to me. Everything it wants to
            tell me unprompted, a finished job, a failed deploy, a wake, arrives as a notice in the
            apps instead.
          </p>

          <Shot
            src="/images/doku/desk-voice.webp"
            width={2728}
            height={1104}
            alt="Seven states of the desk's message box while listening: waiting, heard, talking, a pause, sending, speaking, and didn't catch that"
            caption="The message box while it listens: waiting, heard its name, hearing me, a pause, sending, speaking, and didn't catch that."
          />

          <H2>Scenarios before code</H2>
          <p>
            Behaviour is written down as Gherkin feature files before the code exists, and they run
            on every deploy: against a real daemon over its own WebSocket protocol, with a scripted
            stand-in for the engine, and against the guard, for which commands run, ask or never
            run. The desk pictures on this page were taken against that same stand-in, which is why
            the chats and lights in them are made up.
          </p>

          <H2>What is still missing</H2>
          <p>
            The phone app is still empty, so approvals and notices only reach me at a desk or a
            terminal. Claude Code's own shell tool shows its output to the model before Doku sees
            it, so the scrubber protects the log and the screen but not the model; the broker is
            what closes that, one account at a time. And choosing what a fresh session is handed by
            what the message is about, rather than by date, is still to come.
          </p>
        </Prose>
      </ArticleSheet>

      <FooterSection />
    </div>
  )
}

function Prose({ children }: { children: React.ReactNode }) {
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

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-satoshi text-2xl md:text-3xl font-bold tracking-tight text-gc-ink pt-6">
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
  /** in a grid of pictures, so no space of its own above and below */
  tight?: boolean
}

function Shot({ src, width, height, alt, caption, tight = false }: Readonly<ShotProps>) {
  return (
    <figure className={tight ? "" : "my-10"}>
      {/* small in a grid, so each opens at full size */}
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
          sizes={tight ? "(min-width: 768px) 430px, 100vw" : "(min-width: 1024px) 860px, 100vw"}
          className="h-auto w-full rounded-lg border border-gc-surface-hover"
        />
      </a>
      <figcaption className="mt-3 font-mono text-sm leading-relaxed text-gc-faint">
        {caption}
      </figcaption>
    </figure>
  )
}
