import type { MetadataRoute } from "next"
import { SITE_URL } from "@/lib/site"

export default function robots(): MetadataRoute.Robots {
  return {
    // the dashboard, the sign-in pages, the API and private invites have nothing for a search engine
    rules: { userAgent: "*", allow: "/", disallow: ["/cnet/", "/auth/", "/api/", "/invite"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
