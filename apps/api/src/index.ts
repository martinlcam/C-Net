import "@cnet/core/env"
import { startJackbox } from "./jackbox/runtime"
import { startRevocations } from "./lib/revocations"
import { runPreflightChecks } from "./preflight"
import { createApp } from "./server"

const PORT = process.env.API_PORT || 4000

async function main() {
  await runPreflightChecks()
  // Revoked sessions (lib/revocations.ts): loaded before the first request is answered.
  await startRevocations()

  const app = createApp()

  app.listen(PORT, () => {
    console.log(`C-Net API running on http://localhost:${PORT}`)
  })

  // Off unless JACKBOX_CMD_SECRET and AUTH_COOKIE_DOMAIN are set (docs/jackbox.md).
  startJackbox()
}

main().catch(console.error)
