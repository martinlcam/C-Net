"use client"

import { useEffect } from "react"
import { StatusPage, statusPrimary } from "@/components/StatusPage"

type Props = {
  error: Error & { digest?: string }
  reset: () => void
}

export default function ErrorPage({ error, reset }: Props) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <StatusPage
      code="500"
      title="Something broke"
      primary={{ label: "Try again", href: "/" }}
      primaryButton={
        <button type="button" onClick={reset} className={statusPrimary}>
          Try again
        </button>
      }
      secondary={{ label: "Back to martin.cam", href: "/" }}
    >
      This page hit an error while loading. Trying again often works; if it keeps happening, the
      server is probably having a bad time.
    </StatusPage>
  )
}
