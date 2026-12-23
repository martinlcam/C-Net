import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { config as loadEnv } from "dotenv"

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, "..", "..")
// Next.js only auto-loads `.env*` from `apps/web/`. Monorepo secrets usually live at repo root.
loadEnv({ path: join(repoRoot, ".env") })
loadEnv({ path: join(repoRoot, ".env.local"), override: true })

/*
 * The Delay Lama worklet is served at a fixed path with a max-age, so the page asks for it with
 * its content hash (lib/delay-lama/audio.ts): a deploy that changes it changes its URL. predev and
 * prebuild bundle it before this runs. Should it be missing, a hash of the time still keeps a
 * browser from reusing an older copy.
 */
function delayLamaWorkletVersion() {
  try {
    const bundle = readFileSync(join(__dirname, "public/delay-lama/monksynth-worklet.js"))
    return createHash("sha256").update(bundle).digest("hex").slice(0, 12)
  } catch {
    return Date.now().toString(36)
  }
}

/* @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // `bun run jackbox:dev` serves the site on cnet.localhost and its subdomains; dev only.
  allowedDevOrigins: ["cnet.localhost", "*.cnet.localhost"],
  env: {
    DELAY_LAMA_WORKLET_VERSION: delayLamaWorkletVersion(),
  },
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
