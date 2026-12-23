/*
 * Runs the unit tests of every workspace that has them, with coverage, and gathers the reports
 * under coverage/ for SonarCloud. Bun writes file paths relative to the workspace it ran in;
 * Sonar wants them from the repo root, so they are rewritten on the way.
 *
 * apps/api's tests, which include the Gherkin scenarios, need Postgres and Redis. They are run
 * when DATABASE_URL is set (CI, or locally after `bun run db:start`) and skipped otherwise.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join, relative, resolve } from "node:path"

const WORKSPACES = [
  "packages/core",
  "packages/engine",
  "apps/web",
  "apps/workers",
  "apps/bayd",
  "apps/realtime",
]
if (process.env.DATABASE_URL) WORKSPACES.push("apps/api")
else console.log("DATABASE_URL is not set: skipping apps/api, whose tests need a database.")
const root = resolve(import.meta.dir, "..")
const out = join(root, "coverage")

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

let failed = false
for (const workspace of WORKSPACES) {
  const cwd = join(root, workspace)
  const run = Bun.spawnSync(
    ["bun", "test", "--coverage", "--coverage-reporter=lcov", "--coverage-dir=coverage"],
    { cwd, stdout: "inherit", stderr: "inherit" }
  )
  if (run.exitCode !== 0) failed = true

  const report = readFileSync(join(cwd, "coverage", "lcov.info"), "utf8").replace(
    /^SF:(.+)$/gm,
    (_line, file: string) => `SF:${relative(root, resolve(cwd, file))}`
  )
  writeFileSync(join(out, `${workspace.replace("/", "-")}.lcov`), report)
}

// A failing test still leaves a usable report, which CI uploads before the job is failed.
if (failed) {
  console.log("::error::Some tests failed; coverage was still collected.")
  process.exit(1)
}
