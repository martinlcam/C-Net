import { expect, test } from "bun:test"
import { loadConfiguration, runCucumber } from "@cucumber/cucumber/api"

/*
 * Runs the Gherkin scenarios in features/ from inside `bun test`, so that they are measured by
 * its coverage along with the unit tests. `bun run test:bdd` still runs them on their own.
 */
test("the Gherkin scenarios pass", async () => {
  const { runConfiguration } = await loadConfiguration()
  const { success } = await runCucumber(runConfiguration)
  expect(success).toBe(true)
}, 120_000)
