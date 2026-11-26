import type { MetadataRoute } from "next"
import { SITE_URL } from "@/lib/site"

export default function robots(): MetadataRoute.Robots {
  return {
    // the dashboard, the sign-in pages and the API have nothing for a search engine
    rules: { userAgent: "*", allow: "/", disallow: ["/cnet/", "/auth/", "/api/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
