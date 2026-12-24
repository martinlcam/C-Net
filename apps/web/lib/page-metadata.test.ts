import { describe, expect, test } from "bun:test"
import { pageMetadata, SITE_CARD } from "./page-metadata"

describe("pageMetadata", () => {
  const page = { title: "T | x", cardTitle: "T", description: "D", path: "/p" }

  // Next replaces the root layout's openGraph and twitter whole, so each must be complete.
  test("the twitter card says what the og card says, and both carry an image", () => {
    const m = pageMetadata(page)
    expect(m.openGraph).toMatchObject({
      title: "T",
      description: "D",
      url: "/p",
      siteName: "Martin Cam",
      type: "website",
      images: [SITE_CARD],
    })
    expect(m.twitter).toEqual({
      card: "summary_large_image",
      title: "T",
      description: "D",
      images: [SITE_CARD],
    })
  })

  test("a page with its own image files leaves the images to them", () => {
    const m = pageMetadata({ ...page, image: "file" })
    expect(m.openGraph).not.toHaveProperty("images")
    expect(m.twitter).not.toHaveProperty("images")
    expect(m.twitter.title).toBe("T")
  })
})
