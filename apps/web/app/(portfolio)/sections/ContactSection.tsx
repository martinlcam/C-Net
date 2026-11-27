"use client"

import * as Form from "@radix-ui/react-form"
import { ArrowUpRight, Check, Copy, Mail } from "lucide-react"
import { type FormEvent, useEffect, useState } from "react"
import { FaGithub, FaInstagram, FaLinkedinIn } from "react-icons/fa6"
import { Spinner } from "@/components/Spinner"
import { cell, Reveal, Sheet, SheetTitle, Swap } from "../components/Sheet"

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
const EMAIL = "martin@futurity.work"
const NAME_MAX = 100
const MESSAGE_MAX = 5000

const LINKS = [
  {
    label: "GitHub",
    note: "martinlcam",
    href: "https://github.com/martinlcam",
    icon: <FaGithub />,
  },
  {
    label: "LinkedIn",
    note: "martin-xoku",
    href: "https://www.linkedin.com/in/martin-xoku",
    icon: <FaLinkedinIn />,
  },
  {
    label: "Instagram",
    note: "_martincam_",
    href: "https://www.instagram.com/_martincam_/",
    icon: <FaInstagram />,
  },
]

type Status = "idle" | "sending" | "sent" | "failed"

const field =
  "w-full rounded-lg border border-gc-surface-hover bg-gc-surface/60 px-4 py-3.5 text-base text-gc-ink outline-none transition-[border-color,box-shadow,background-color] duration-150 ease-snap placeholder:text-gc-faint focus:border-gc-ink focus:bg-gc-paper focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)] data-[invalid]:border-accent-red-60"
const row =
  "group/row flex items-center gap-5 rounded-lg px-3 py-4 text-xl outline-none transition-colors duration-150 ease-snap hover:bg-gc-surface focus-visible:bg-gc-surface"
const chip =
  "flex size-14 shrink-0 items-center justify-center rounded-lg bg-gc-surface-hover text-gc-faint [&_svg]:size-6"
const nudge =
  "ml-auto size-6 text-gc-faint transition-transform duration-150 ease-snap group-hover/row:translate-x-0.5 group-hover/row:-translate-y-0.5 group-hover/row:text-gc-ink"

/* the count turns red as it nears the limit */
function Count({ used, max }: Readonly<{ used: number; max: number }>) {
  return (
    <span
      className={`text-xs tabular-nums transition-colors duration-150 ease-snap ${
        used > max * 0.9 ? "text-accent-red-70" : "text-gc-faint"
      }`}
    >
      {used}/{max}
    </span>
  )
}

/*
 * The left two columns say how to reach me without the form (the address,
 * with a button that copies it, and the social links); the right two hold the
 * form, whose button reports sending, sent and failed in place.
 */
const RAIL_CUT = "polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%)"

export function ContactSection() {
  /** Avoid hydration mismatches: password managers inject data-* attrs into forms after paint. */
  const [formMounted, setFormMounted] = useState(false)
  useEffect(() => setFormMounted(true), [])

  const [formData, setFormData] = useState({ name: "", email: "", message: "" })
  const [status, setStatus] = useState<Status>("idle")
  const [copied, setCopied] = useState(false)

  // "Sent" and "Copied" hold for a moment, then the buttons settle back
  useEffect(() => {
    if (status !== "sent") return
    const timer = window.setTimeout(() => setStatus("idle"), 4000)
    return () => window.clearTimeout(timer)
  }, [status])
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setStatus("sending")

    try {
      const response = await fetch(`${API_BASE}/contact`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      })
      const result = await response.json()

      if (result.success) {
        setStatus("sent")
        setFormData({ name: "", email: "", message: "" })
      } else {
        setStatus("failed")
      }
    } catch {
      setStatus("failed")
    }
  }

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(EMAIL)
      setCopied(true)
    } catch {
      // no clipboard access: the address is still on screen to select
    }
  }

  return (
    <Sheet id="contact" rows="lg:grid-rows-[96px_auto]">
      <div
        className={`${cell} hidden lg:block lg:col-start-1 lg:row-start-1 lg:row-span-2`}
        aria-hidden="true"
      >
        <span className="absolute top-24 -right-px size-11 border border-gc-ink bg-gc-violet" />
      </div>
      <div
        className={`${cell} hidden lg:block lg:col-start-6 lg:row-start-1 lg:row-span-2`}
        aria-hidden="true"
      >
        {/* a tall slab with its outer top corner cut at 45°; the ink shape a hairline larger
            behind it stands in for the border a clipped corner cannot draw */}
        <span
          className="absolute -left-px bottom-24 h-44 w-11 bg-gc-ink"
          style={{ clipPath: RAIL_CUT }}
        >
          <span className="absolute inset-px bg-gc-green" style={{ clipPath: RAIL_CUT }} />
        </span>
      </div>

      <SheetTitle id="contact" title="Contact" note="Email / Form" index="04" />

      <div className={`${cell} px-6 py-8 lg:col-start-2 lg:col-span-2 lg:row-start-2`}>
        <Reveal>
          <h3 className="sr-only">Email and social links for Martin Cam</h3>
          <p className="mb-4 max-w-[26ch] text-[27px] font-medium leading-[1.22] tracking-[-0.012em]">
            Say hi.
          </p>
          <p className="mb-8 max-w-[52ch] text-base leading-relaxed text-gc-ink-soft">
            Or skip the form:
          </p>

          <ul className="-mx-3 flex flex-col gap-1">
            <li className="flex items-center gap-1">
              <a href={`mailto:${EMAIL}`} className={`${row} flex-1`}>
                <span className={chip}>
                  <Mail aria-hidden="true" />
                </span>
                <span className="flex flex-col leading-snug">
                  <span>Email</span>
                  <span className="text-base text-gc-faint">{EMAIL}</span>
                </span>
              </a>
              <button
                type="button"
                onClick={copyEmail}
                className="mr-3 flex h-11 shrink-0 items-center rounded-lg border border-gc-surface-hover px-4 text-base text-gc-ink-soft outline-none transition-[border-color,box-shadow] duration-150 ease-snap hover:border-gc-ink focus-visible:border-gc-ink focus-visible:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"
              >
                <Swap id={copied ? "copied" : "copy"}>
                  {copied ? (
                    <>
                      <Check className="size-4" aria-hidden="true" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="size-4" aria-hidden="true" /> Copy
                    </>
                  )}
                </Swap>
              </button>
            </li>
            {LINKS.map((link) => (
              <li key={link.label}>
                <a href={link.href} target="_blank" rel="noopener noreferrer" className={row}>
                  <span className={chip} aria-hidden="true">
                    {link.icon}
                  </span>
                  <span className="flex flex-col leading-snug">
                    <span>{link.label}</span>
                    <span className="text-base text-gc-faint">{link.note}</span>
                  </span>
                  <ArrowUpRight className={nudge} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>

      <div className={`${cell} px-6 py-8 lg:col-start-4 lg:col-span-2 lg:row-start-2`}>
        <Reveal delay={0.06}>
          <h3 className="sr-only">Send Martin Cam a message</h3>
          {formMounted ? (
            <Form.Root onSubmit={handleSubmit} className="flex flex-col gap-5">
              <Form.Field name="name">
                <div className="mb-2 flex items-baseline justify-between">
                  <Form.Label className="text-sm font-medium">Name</Form.Label>
                  <Count used={formData.name.length} max={NAME_MAX} />
                </div>
                <Form.Control asChild>
                  <input
                    type="text"
                    required
                    maxLength={NAME_MAX}
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="ex. Toby Fox"
                    className={field}
                  />
                </Form.Control>
                <Form.Message
                  match="valueMissing"
                  className="mt-2 block text-sm text-accent-red-70"
                >
                  Tell me who you are.
                </Form.Message>
              </Form.Field>

              <Form.Field name="email">
                <Form.Label className="mb-2 block text-sm font-medium">Email</Form.Label>
                <Form.Control asChild>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="waddle-doo@website.com"
                    className={field}
                  />
                </Form.Control>
                <Form.Message
                  match="valueMissing"
                  className="mt-2 block text-sm text-accent-red-70"
                >
                  I need an address to reply to.
                </Form.Message>
                <Form.Message
                  match="typeMismatch"
                  className="mt-2 block text-sm text-accent-red-70"
                >
                  That doesn't look like an email address.
                </Form.Message>
              </Form.Field>

              <Form.Field name="message">
                <div className="mb-2 flex items-baseline justify-between">
                  <Form.Label className="text-sm font-medium">Share more details</Form.Label>
                  <Count used={formData.message.length} max={MESSAGE_MAX} />
                </div>
                <Form.Control asChild>
                  <textarea
                    required
                    maxLength={MESSAGE_MAX}
                    rows={5}
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    placeholder="Describe what you need..."
                    className={`${field} resize-none`}
                  />
                </Form.Control>
                <Form.Message
                  match="valueMissing"
                  className="mt-2 block text-sm text-accent-red-70"
                >
                  Add a few words about what you need.
                </Form.Message>
              </Form.Field>

              <Form.Submit
                disabled={status === "sending"}
                className={`flex h-14 w-full items-center justify-center rounded-lg text-lg font-medium outline-none transition-[background-color,color,box-shadow] duration-150 ease-snap focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)] disabled:cursor-progress ${
                  status === "sent"
                    ? "bg-gc-green text-gc-ink"
                    : "bg-gc-ink text-gc-paper hover:bg-gc-ink-soft"
                }`}
              >
                <Swap id={status === "failed" ? "idle" : status}>
                  {status === "sending" && (
                    <>
                      <Spinner name="syncing" size={22} /> Sending
                    </>
                  )}
                  {status === "sent" && (
                    <>
                      <Check className="size-5" aria-hidden="true" /> Sent
                    </>
                  )}
                  {(status === "idle" || status === "failed") && "Send message"}
                </Swap>
              </Form.Submit>

              <output className="block min-h-5 text-sm text-gc-ink-soft">
                {status === "sent" && "Message sent. I'll get back to you soon."}
                {status === "failed" && (
                  <span className="text-accent-red-70">
                    Something went wrong. Please try again or email me directly.
                  </span>
                )}
              </output>
            </Form.Root>
          ) : (
            <div className="flex flex-col gap-5" aria-hidden="true">
              <div className="h-[84px] animate-pulse rounded-lg bg-gc-surface" />
              <div className="h-[84px] animate-pulse rounded-lg bg-gc-surface" />
              <div className="h-[180px] animate-pulse rounded-lg bg-gc-surface" />
              <div className="h-14 animate-pulse rounded-lg bg-gc-surface-hover" />
            </div>
          )}
        </Reveal>
      </div>
    </Sheet>
  )
}
