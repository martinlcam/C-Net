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

/*
 * proxy.ts names the feature a host is routed to in this request header (it sets or deletes it on
 * every request it runs on); these rewrites serve it. They run after the proxy and, unlike a
 * rewrite from the proxy, stay internal whatever `next start -H` is, so the page sees the real
 * Host. The paths the proxy's matcher skips are skipped here too, so a header a visitor sent
 * there can never turn a cached /_next/static file into a page.
 */
const HOST_ROUTE_HEADER = "x-cnet-host-route"
const PROXIED_PATH = "/:path((?!_next/static/|_next/image|favicon\\.ico$).*)"
const routedTo = (route) => [{ type: "header", key: HOST_ROUTE_HEADER, value: route }]

export const hostRouteRewrites = [
  { source: PROXIED_PATH, has: routedTo("jackbox"), destination: "/jackbox" },
  { source: PROXIED_PATH, has: routedTo("jackbox-card"), destination: "/jackbox/card" },
  {
    source: "/:eventId((?!favicon\\.ico$)[^/]+)",
    has: routedTo("invite"),
    destination: "/invite/:eventId",
  },
  { source: PROXIED_PATH, has: routedTo("invite"), destination: "/invite" },
]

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
  async rewrites() {
    return { beforeFiles: hostRouteRewrites, afterFiles: [], fallback: [] }
  },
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
      {
        // The cartridges' cover pictures: asked for at a click, and again by each drawing of
        // the cartridge, which must find them already here.
        source: "/jackbox/covers/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
      {
        // The traced covers the boxes on the shelf wear, one small SVG a pack.
        source: "/jackbox/boxes/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
      {
        // The console's traced picture, put on the page layer by layer from this one file.
        source: "/jackbox/console.svg",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
    ]
  },
}

export default nextConfig
