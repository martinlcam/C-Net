"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Spinner } from "@/components/Spinner"
import { JackboxApiError, jackboxApi } from "@/lib/jackbox-api"
import { Button } from "@/stories/button/button"

/*
 * Get a one-time code and post it to the shelf host as a top-level form submission. A form
 * post, so the code travels in the body: never in a URL, a log line, the history or a Referer.
 */
export function HandOff({ claimUrl, signIn }: Readonly<{ claimUrl: string; signIn: string }>) {
  const form = useRef<HTMLFormElement>(null)
  const code = useRef<HTMLInputElement>(null)
  const [failed, setFailed] = useState(false)

  const go = useCallback(async () => {
    setFailed(false)
    try {
      const { code: value } = await jackboxApi.handoff()
      if (!form.current || !code.current) return
      code.current.value = value
      form.current.submit()
    } catch (error) {
      if (error instanceof JackboxApiError && error.status === 401) {
        window.location.assign(signIn)
        return
      }
      setFailed(true)
    }
  }, [signIn])

  useEffect(() => {
    void go()
  }, [go])

  return (
    <main className="flex min-h-dvh items-center justify-center px-6">
      <form ref={form} method="post" action={claimUrl} className="hidden">
        <input ref={code} type="hidden" name="code" />
      </form>
      {failed ? (
        <div className="flex flex-col items-center gap-4 text-center">
          <p>Could not open the shelf.</p>
          <Button onClick={() => void go()}>Try again</Button>
        </div>
      ) : (
        <Spinner size={28} label="Opening the shelf" />
      )}
    </main>
  )
}
