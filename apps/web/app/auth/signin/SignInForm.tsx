"use client"

import * as Form from "@radix-ui/react-form"
import * as PasswordToggleField from "@radix-ui/react-password-toggle-field"
import { Eye, EyeOff } from "lucide-react"
import Link from "next/link"
import { signIn } from "next-auth/react"
import { type FormEvent, useRef, useState } from "react"
import { AsciiBlob } from "@/components/AsciiBlob"
import { Spinner } from "@/components/Spinner"
import { TurnstileBox } from "@/components/TurnstileBox"
import { TURNSTILE_FIELD } from "@/lib/turnstile"

type Props = {
  callbackUrl: string
  /** Why the visitor was sent here (a failed or required sign-in), in plain words. */
  reason: string | null
  /** The Turnstile widget's site key; null where the human check is switched off. */
  turnstileSiteKey: string | null
}

type Point = { x: number; y: number }

const field =
  "h-14 w-full rounded-lg border border-gc-surface-hover bg-gc-paper/70 px-5 text-lg text-gc-ink shadow-[0_1px_2px_rgb(0_0_0/0.05)] outline-none transition-[border-color,box-shadow] duration-150 ease-snap placeholder:text-gc-faint focus:border-gc-ink focus:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"

/* roughly where the caret sits in a field, so the blob can watch you type */
function caretOf(input: HTMLInputElement): Point {
  const box = input.getBoundingClientRect()
  const typed = Math.min(box.width - 40, 20 + input.value.length * 10)
  return { x: box.left + typed, y: box.top + box.height / 2 }
}

/*
 * The fields are Radix's Form and its password field with a show/hide toggle,
 * which keeps the caret and focus in place when the toggle is pressed.
 */
export function SignInForm({ callbackUrl, reason, turnstileSiteKey }: Readonly<Props>) {
  const [show, setShow] = useState(false)
  const [inPassword, setInPassword] = useState(false)
  const [lookAt, setLookAt] = useState<Point | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(reason)
  const [humanToken, setHumanToken] = useState<string | null>(null)
  const password = useRef<HTMLInputElement>(null)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setNotice("Sorry, password login not supported yet.")
  }

  return (
    <div className="flex w-full max-w-[440px] flex-col items-center">
      {/* he shuts his eyes while a hidden password is being typed */}
      <AsciiBlob
        mood={inPassword && !show ? "shut" : "watching"}
        lookAt={lookAt}
        className="mb-6 w-full max-w-[400px]"
      />

      <Form.Root onSubmit={handleSubmit} className="flex w-full flex-col gap-3">
        <Form.Field name="email">
          <Form.Label className="sr-only">Email</Form.Label>
          <Form.Control asChild>
            <input
              type="email"
              autoComplete="email"
              placeholder="Email"
              className={field}
              onFocus={(event) => setLookAt(caretOf(event.currentTarget))}
              onChange={(event) => setLookAt(caretOf(event.currentTarget))}
              onBlur={() => setLookAt(null)}
            />
          </Form.Control>
          <Form.Message match="typeMismatch" className="mt-2 block px-1 text-sm text-gc-ink-soft">
            That doesn't look like an email address.
          </Form.Message>
        </Form.Field>

        <Form.Field
          name="password"
          className="relative"
          onFocus={() => setInPassword(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setInPassword(false)
              setLookAt(null)
            }
          }}
        >
          <Form.Label className="sr-only">Password</Form.Label>
          <PasswordToggleField.Root visible={show} onVisibilityChange={setShow}>
            <Form.Control asChild>
              <PasswordToggleField.Input
                ref={password}
                autoComplete="current-password"
                placeholder="Password"
                className={`${field} pr-14`}
                onFocus={(event) => setLookAt(caretOf(event.currentTarget))}
                onChange={(event) => setLookAt(caretOf(event.currentTarget))}
              />
            </Form.Control>
            <PasswordToggleField.Toggle
              className="absolute top-1/2 right-3 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-gc-faint outline-none transition-colors duration-150 ease-snap hover:text-gc-ink focus-visible:bg-gc-surface-hover focus-visible:text-gc-ink"
              aria-label={show ? "Hide password" : "Show password"}
            >
              <PasswordToggleField.Icon className="size-5" visible={<EyeOff />} hidden={<Eye />} />
            </PasswordToggleField.Toggle>
          </PasswordToggleField.Root>
        </Form.Field>

        <Form.Submit className="mt-1 h-14 w-full rounded-lg bg-gc-ink text-lg font-medium text-gc-paper outline-none transition-[background-color,box-shadow] duration-150 ease-snap hover:bg-gc-ink-soft focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]">
          Sign in
        </Form.Submit>

        <output className="block min-h-5 text-center text-sm text-gc-ink-soft">{notice}</output>
      </Form.Root>

      <div className="my-2 flex w-full items-center gap-3 text-xs text-gc-faint">
        <span className="h-px flex-1 bg-gc-surface-hover" />
        <span>or</span>
        <span className="h-px flex-1 bg-gc-surface-hover" />
      </div>

      {turnstileSiteKey && (
        <TurnstileBox siteKey={turnstileSiteKey} onToken={setHumanToken} className="mt-2" />
      )}

      <button
        type="button"
        disabled={leaving || (turnstileSiteKey !== null && !humanToken)}
        onClick={() => {
          // the page stays up until Google answers, so say something is happening
          setLeaving(true)
          const human = humanToken ? { [TURNSTILE_FIELD]: humanToken } : {}
          signIn("google", { callbackUrl, ...human }).catch(() => setLeaving(false))
        }}
        className="mt-2 flex h-14 w-full items-center justify-center gap-3 rounded-lg border border-gc-surface-hover bg-gc-paper/70 text-lg text-gc-ink shadow-[0_1px_2px_rgb(0_0_0/0.05)] outline-none transition-[border-color,box-shadow,opacity] duration-150 ease-snap hover:border-gc-ink focus-visible:border-gc-ink focus-visible:shadow-[0_0_0_3px_var(--color-gc-surface-hover)] disabled:opacity-60 disabled:hover:border-gc-surface-hover"
      >
        <svg className="size-5" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          />
        </svg>
        Continue with Google
        {leaving && <Spinner size={20} label="Opening Google sign-in" />}
      </button>

      <Link
        href="/"
        className="mt-6 text-sm text-gc-faint underline-offset-4 outline-none hover:text-gc-ink hover:underline focus-visible:text-gc-ink focus-visible:underline"
      >
        Back to martin.cam
      </Link>
    </div>
  )
}
