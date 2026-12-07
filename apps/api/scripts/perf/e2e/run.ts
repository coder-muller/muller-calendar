/**
 * End-to-end regression suite (headless Chromium, playwright-core).
 *
 *   PERF_DB=calendar_perf_e2e bun run perf:seed --scale 0.1     # fresh data first
 *   PERF_DB=calendar_perf_e2e bun run perf:e2e --root <repo> --label <x>
 *       [--port 3500] [--only 01,05] [--headed] [--executable <chrome>]
 *
 * Starts that checkout's API (with its built web app) on the e2e database and
 * runs every flow, writing perf-results/e2e/<label>/<step>[--name].png and
 * results.json. Exit code 1 when any step fails. See README.md.
 */
/* oxlint-disable unicorn/consistent-function-scoping, unicorn/prefer-add-event-listener, typescript/no-unsafe-type-assertion, typescript/no-unnecessary-boolean-literal-compare, eslint/no-await-in-loop */
// Setup steps run one after another on purpose.
import { writeFileSync } from "node:fs"
import { join, resolve } from "node:path"

import { chromium } from "playwright-core"

import { PERF_DB_NAME } from "../session"
import {
  RESULTS_DIR,
  THIS_ROOT,
  createSessions,
  flag,
  option,
  startApi,
} from "../lib-server"
import { runAppFlows } from "./flows-app"
import { runCalendarFlows } from "./flows-calendar"
import {
  DESKTOP,
  apiClient,
  createSuite,
  onlySteps,
  openContext,
  openPage,
  type StepResult,
} from "./harness"

const ROOT = resolve(option("root", THIS_ROOT)!)
const LABEL = option("label", "e2e")!
const PORT = Number(option("port", "3500"))
const EXECUTABLE = option("executable")

/** The suite writes and reads data: never on the shared bench databases. */
if (PERF_DB_NAME === "calendar_perf" || !process.env.PERF_DB) {
  throw new Error(
    "perf:e2e needs its own database: PERF_DB=calendar_perf_e2e bun run perf:seed --scale 0.1, then the same PERF_DB for perf:e2e"
  )
}

async function main() {
  const outDir = join(RESULTS_DIR, "e2e", LABEL)
  console.log(
    `E2E "${LABEL}" from ${ROOT} on :${PORT}, database ${PERF_DB_NAME}`
  )
  const sessions = await createSessions(["owner", "member", "intern"])
  const api = await startApi({ root: ROOT, port: PORT, serveWeb: true })
  const browser = await chromium.launch({
    headless: !flag("headed"),
    executablePath: EXECUTABLE,
    args: ["--disable-extensions", "--no-first-run", "--hide-scrollbars"],
  })
  onlySteps(option("only")?.split(","))
  const suite = createSuite(outDir)
  const started = Date.now()
  try {
    const login = (key: "owner" | "member" | "intern") => ({
      key,
      cookie: sessions.users[key].cookie,
      spaceId: sessions.users[key].organizationId,
    })
    const owner = login("owner")
    const ownerApi = apiClient(api.baseUrl, owner)
    const internLogin = login("intern")
    const internApi = apiClient(api.baseUrl, internLogin)
    const generalId = (await ownerApi.calendars()).find(
      (c) => c.name === "Geral"
    )!.id

    const context = await openContext(browser, api.baseUrl, owner, DESKTOP)
    const page = await openPage(context, "owner")
    const ctx = { suite, page, api: ownerApi, baseUrl: api.baseUrl, generalId }

    await runCalendarFlows(ctx)
    await runAppFlows(ctx, browser, { owner, intern: internLogin }, internApi)
    await context.close()
  } finally {
    await browser.close()
    await api.stop()
    await sessions.cleanup()
  }

  const results: StepResult[] = suite.results
  const failed = results.filter((r) => r.status === "fail")
  const summary = {
    label: LABEL,
    root: ROOT,
    database: PERF_DB_NAME,
    date: new Date().toISOString(),
    durationMs: Date.now() - started,
    passed: results.length - failed.length,
    failed: failed.length,
    steps: results,
  }
  writeFileSync(join(outDir, "results.json"), JSON.stringify(summary, null, 2))

  console.log("\nStep                      result  errors  screenshots")
  for (const r of results) {
    const errors =
      r.consoleErrors.length +
      r.pageErrors.length +
      r.failedRequests.length +
      r.badStatus.length
    console.log(
      `${r.id.padEnd(25)} ${r.status.padEnd(7)} ${String(errors).padEnd(7)} ${r.screenshots.join(", ")}`
    )
  }
  console.log(
    `\n${summary.passed}/${results.length} steps passed in ${(summary.durationMs / 1000).toFixed(0)}s -> ${join(outDir, "results.json")}`
  )
  if (failed.length > 0) process.exit(1)
}

await main()
