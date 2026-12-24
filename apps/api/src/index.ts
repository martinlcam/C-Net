import "@cnet/core/env"
import { listenHost } from "@cnet/core/net/listen-host"
import { startJackbox } from "./jackbox/runtime"
import { startRevocations } from "./lib/revocations"
import { runPreflightChecks } from "./preflight"
import { createApp } from "./server"

const PORT = Number(process.env.API_PORT || 4000)
// Loopback outside development: Caddy is the only caller (docs/jackbox.md, "Listeners").
const HOST = listenHost("API_HOST")

async function main() {
  await runPreflightChecks()
  // Revoked sessions (lib/revocations.ts): loaded before the first request is answered.
  await startRevocations()

  const app = createApp()

  const ready = () => console.log(`C-Net API running on http://${HOST ?? "localhost"}:${PORT}`)
  if (HOST) app.listen(PORT, HOST, ready)
  else app.listen(PORT, ready)

  // Off unless JACKBOX_CMD_SECRET and JACKBOX_SEAT_SECRET are set (docs/jackbox.md).
  startJackbox()
}

main().catch(console.error)
