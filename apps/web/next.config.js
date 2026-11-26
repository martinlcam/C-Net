import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { config as loadEnv } from "dotenv"

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, "..", "..")
// Next.js only auto-loads `.env*` from `apps/web/`. Monorepo secrets usually live at repo root.
loadEnv({ path: join(repoRoot, ".env") })
loadEnv({ path: join(repoRoot, ".env.local"), override: true })

/* @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  typescript: {
    ignoreBuildErrors: false,
  },
  transpilePackages: ["@cnet/db", "@cnet/api-client", "@cnet/core", "@cnet/engine"],
  // Files in /public are served with max-age=0 by default, so every visit re-asks for each
  // font and image. Fonts carry a version in their URL and never change under it; images can
  // be a day stale and refresh in the background.
  async headers() {
    return [
      {
        source: "/fonts/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/images/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
    ]
  },
}

export default nextConfig
