import Link from "next/link"
import type { ReactNode } from "react"
import { AsciiBlob } from "@/components/AsciiBlob"

type Action = { label: string; href: string }

type Props = {
  /** The heading: the HTTP status that fits the error. */
  code: string
  /** What happened, in a sentence. */
  title: string
  children: ReactNode
  primary: Action
  secondary?: Action
  /** Rendered in place of the primary link, for an action that is not a link. */
  primaryButton?: ReactNode
}

export const statusPrimary =
  "flex h-14 w-full items-center justify-center rounded-lg bg-gc-ink text-lg font-medium text-gc-paper outline-none transition-[background-color,box-shadow] duration-150 ease-snap hover:bg-gc-ink-soft focus-visible:shadow-[0_0_0_3px_var(--color-gc-blue)]"

const statusSecondary =
  "flex h-14 w-full items-center justify-center rounded-lg border border-gc-surface-hover bg-gc-paper/70 text-lg text-gc-ink shadow-[0_1px_2px_rgb(0_0_0/0.05)] outline-none transition-[border-color,box-shadow] duration-150 ease-snap hover:border-gc-ink focus-visible:border-gc-ink focus-visible:shadow-[0_0_0_3px_var(--color-gc-surface-hover)]"

/*
 * The one layout for pages where something went wrong (a failed sign-in, a
 * missing page, a crash): the sign-in page's Bugcat blob, with his eyes
 * crossed out, over a short explanation and one or two ways on.
 */
export function StatusPage({
  code,
  title,
  children,
  primary,
  secondary,
  primaryButton,
}: Readonly<Props>) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gc-page px-6 py-12 text-gc-ink">
      <div className="flex w-full max-w-[440px] flex-col items-center text-center">
        <AsciiBlob mood="sorry" className="mb-4 w-full max-w-[300px]" />
        <h1 className="text-6xl font-bold leading-none tracking-tight">{code}</h1>
        <p className="mt-4 text-xl font-medium">{title}</p>
        <p className="mt-2 max-w-[38ch] text-base leading-relaxed text-gc-ink-soft">{children}</p>
        <div className="mt-8 flex w-full flex-col gap-3">
          {primaryButton ?? (
            <Link href={primary.href} className={statusPrimary}>
              {primary.label}
            </Link>
          )}
          {secondary && (
            <Link href={secondary.href} className={statusSecondary}>
              {secondary.label}
            </Link>
          )}
        </div>
      </div>
    </main>
  )
}
