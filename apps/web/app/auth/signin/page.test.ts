import { describe, expect, test } from "bun:test"
import { JACKBOX_CARD_IMAGE, JACKBOX_CARD_TITLE } from "@/lib/jackbox-card"
import { generateMetadata } from "./page"

type Params = { callbackUrl?: string | string[]; error?: string }

const meta = (searchParams: Params) =>
  generateMetadata({ searchParams: Promise.resolve(searchParams) })

describe("the sign-in page's metadata", () => {
  // jackbox.martin.cam sends a signed-out crawler through /jackbox/go to here.
  test("for the shelf's hand-off it is the shelf's card", async () => {
    const handOff: Params[] = [
      { callbackUrl: "/jackbox/go" },
      { callbackUrl: "/jackbox/go", error: "Unauthorized" },
      { callbackUrl: ["/jackbox/go", "/x"] },
    ]
    for (const params of handOff) {
      const m = await meta(params)
      expect(m.openGraph).toMatchObject({
        title: JACKBOX_CARD_TITLE,
        url: "https://jackbox.martin.cam/",
        images: [JACKBOX_CARD_IMAGE],
      })
      expect(m.twitter).toMatchObject({
        card: "summary_large_image",
        title: JACKBOX_CARD_TITLE,
        images: [JACKBOX_CARD_IMAGE],
      })
      expect(m.robots).toEqual({ index: false, follow: false })
    }
  })

  test("anywhere else it keeps the site's card", async () => {
    const elsewhere: Params[] = [
      {},
      { callbackUrl: "/cnet/dashboard" },
      { callbackUrl: "/jackbox/go/x" },
      { callbackUrl: "//jackbox/go" },
    ]
    for (const params of elsewhere) {
      const m = await meta(params)
      expect(m.title).toBe("Sign in to C-Net")
      expect(m.openGraph).toBeUndefined()
      expect(m.twitter).toBeUndefined()
    }
  })
})
