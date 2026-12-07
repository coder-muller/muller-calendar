/**
 * Real-browser UX timing (headless Chromium via playwright-core).
 *
 *   bun run perf:browser --label baseline [--root <repo>] [--port 3200]
 *       [--runs 5] [--profiles normal,cpu4x] [--only cold,warm,interact]
 *       [--headed] [--executable <path to chrome>]
 *
 * Starts the API from --root with WEB_DIST=<root>/apps/web/dist (the built web
 * app) against calendar_perf, and logs in as owner@perf.local by adding the
 * signed session cookie. Per profile (normal / cpu4x = 4x CPU throttling via
 * CDP) and per run (fresh browser context each):
 *
 *   cold    cache disabled; /calendar?date=2026-12-07 (week view)
 *   warm    cache enabled, primed by a first visit, then a second load
 *   interact (on the warm page): palette open + search, event peek, next week x10,
 *            month view, next month x5
 *
 * Writes perf-results/browser-<label>.json and prints a median / p90 table.
 * Run it when the machine is quiet: every number is wall-clock.
 */
// Steps run one after another on purpose: every number is a wall-clock sample
// taken while nothing else runs in the browser.
/* oxlint-disable eslint/no-await-in-loop */
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import {
  chromium,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
} from "playwright-core"

import {
  RESULTS_DIR,
  THIS_ROOT,
  createSessions,
  flag,
  option,
  sleep,
  startApi,
} from "./lib-server"
import { resolve } from "node:path"

const ROOT = resolve(option("root", THIS_ROOT)!)
const PORT = Number(option("port", "3200"))
const LABEL = option("label", "baseline")!
const RUNS = Number(option("runs", "5"))
const PROFILES = option("profiles", "normal,cpu4x")!.split(",")
const ONLY = new Set(option("only", "cold,warm,interact")!.split(","))
const EXECUTABLE = option("executable")
const PATH = option("path", "/calendar?date=2026-12-07")!
const SETTLE_MS = Number(option("settle", "1500"))
const TIMEOUT = 45_000
const CPU_RATE: Record<string, number> = { normal: 1, cpu4x: 4 }

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

function percentile(sorted: number[], p: number) {
  if (sorted.length === 0) return NaN
  return sorted[
    Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))
  ]
}
type Stat = { n: number; median: number; p90: number; min: number; max: number }
const formatNumber = (n: number, digits = 0) =>
  Number.isFinite(n) ? n.toFixed(digits) : "-"
function stat(samples: number[]): Stat {
  const s = samples.filter((x) => Number.isFinite(x)).toSorted((a, b) => a - b)
  return {
    n: s.length,
    median: percentile(s, 0.5),
    p90: percentile(s, 0.9),
    min: s[0] ?? NaN,
    max: s.at(-1) ?? NaN,
  }
}

// ---------------------------------------------------------------------------
// Page instrumentation
// ---------------------------------------------------------------------------

/** What INIT_SCRIPT records on `window` for the timing code to read. */
type PerfMarks = {
  fcp: number | null
  lcp: number | null
  firstEvent: number | null
  longTasks: [number, number][]
}

declare global {
  interface Window {
    /** Set by INIT_SCRIPT before the app runs. */
    perfMarks: PerfMarks
    /** In-flight `/api/spaces/events` fetches, counted by INIT_SCRIPT. */
    pendingEvents: number
  }
}

/** Runs before the app on every navigation. */
const INIT_SCRIPT = `
(() => {
  const w = window;
  w.perfMarks = { fcp: null, lcp: null, firstEvent: null, longTasks: [] };
  // In-flight /events fetches (month navigation is "ready" when the title
  // moved on and none is pending: month cards keep the same keys across months).
  w.pendingEvents = 0;
  const realFetch = w.fetch.bind(w);
  w.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || String(input);
    const track = url.includes('/api/spaces/events') && !url.includes('/search');
    if (!track) return realFetch(input, init);
    w.pendingEvents++;
    return realFetch(input, init).finally(() => { w.pendingEvents--; });
  };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.name === 'first-contentful-paint') w.perfMarks.fcp = e.startTime;
    }).observe({ type: 'paint', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.perfMarks.lcp = e.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.perfMarks.longTasks.push([e.startTime, e.duration]);
    }).observe({ type: 'longtask', buffered: true });
  } catch {}
  const visible = () => {
    for (const el of document.querySelectorAll('[data-event-id]')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return true;
    }
    return false;
  };
  const check = () => {
    if (w.perfMarks.firstEvent === null && visible()) {
      w.perfMarks.firstEvent = performance.now();
      return true;
    }
    return w.perfMarks.firstEvent !== null;
  };
  const start = () => {
    new MutationObserver(() => { check(); }).observe(document, { subtree: true, childList: true, attributes: true });
    const tick = () => { if (!check()) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };
  if (document.documentElement) start();
  else document.addEventListener('readystatechange', start, { once: true });
})();
`

type Collector = {
  requests: number
  jsRequests: number
  failed: string[]
  badStatus: string[]
  consoleErrors: string[]
  pageErrors: string[]
}

function collect(page: Page): Collector {
  const c: Collector = {
    requests: 0,
    jsRequests: 0,
    failed: [],
    badStatus: [],
    consoleErrors: [],
    pageErrors: [],
  }
  page.on("request", (req) => {
    c.requests++
    if (
      /\.m?js(\?|$)/.test(
        new URL(req.url()).pathname + new URL(req.url()).search
      )
    )
      c.jsRequests++
  })
  page.on("requestfailed", (req) => {
    const err = req.failure()?.errorText ?? "failed"
    // Navigations/unmounts abort in-flight fetches and the SSE stream: not errors.
    if (err.includes("ERR_ABORTED")) return
    c.failed.push(`${req.method()} ${req.url()} ${err}`)
  })
  page.on("response", (res) => {
    if (res.status() >= 400)
      c.badStatus.push(`${res.status()} ${res.request().method()} ${res.url()}`)
  })
  page.on("console", (msg) => {
    if (msg.type() === "error") c.consoleErrors.push(msg.text().slice(0, 300))
  })
  page.on("pageerror", (err) => c.pageErrors.push(String(err).slice(0, 300)))
  return c
}

type LoadMetrics = {
  firstEventMs: number
  fcpMs: number
  lcpMs: number
  jsEncodedKB: number
  jsDecodedKB: number
  requests: number
  jsRequests: number
  jsNetworkRequests: number
  longTaskTotalMs: number
  longTaskBeforeEventMs: number
  longTaskCount: number
  heapUsedMB: number
}

async function readLoad(
  page: Page,
  cdp: CDPSession,
  c: Collector
): Promise<LoadMetrics> {
  await page.waitForFunction(
    () => window.perfMarks.firstEvent !== null,
    undefined,
    {
      timeout: TIMEOUT,
    }
  )
  await sleep(SETTLE_MS)
  const data = await page.evaluate(() => {
    const perf = window.perfMarks
    const res = performance
      .getEntriesByType("resource")
      .filter(
        (e): e is PerformanceResourceTiming =>
          e instanceof PerformanceResourceTiming
      )
      .filter((e) => /\.m?js$/.test(new URL(e.name).pathname))
    return {
      perf,
      encoded: res.reduce((a, e) => a + e.transferSize, 0),
      decoded: res.reduce((a, e) => a + e.decodedBodySize, 0),
      jsNetwork: res.filter((e) => e.transferSize > 0).length,
    }
  })
  await cdp.send("HeapProfiler.collectGarbage")
  const metrics = (await cdp.send("Performance.getMetrics")).metrics
  const heap = metrics.find((m) => m.name === "JSHeapUsedSize")?.value ?? NaN
  const lt = data.perf.longTasks
  const firstEvent = data.perf.firstEvent ?? NaN
  return {
    firstEventMs: firstEvent,
    fcpMs: data.perf.fcp ?? NaN,
    lcpMs: data.perf.lcp ?? NaN,
    jsEncodedKB: data.encoded / 1024,
    jsDecodedKB: data.decoded / 1024,
    requests: c.requests,
    jsRequests: c.jsRequests,
    jsNetworkRequests: data.jsNetwork,
    longTaskTotalMs: lt.reduce((a, [, d]) => a + d, 0),
    longTaskBeforeEventMs: lt
      .filter(([s]) => s < firstEvent)
      .reduce((a, [, d]) => a + d, 0),
    longTaskCount: lt.length,
    heapUsedMB: heap / 1024 / 1024,
  }
}

// ---------------------------------------------------------------------------
// In-page timed interactions (t0 and the end are both taken inside the page,
// so Playwright's round trips do not pollute the numbers)
// ---------------------------------------------------------------------------

const WEEK_SEL = "[data-event-id]"
const MONTH_SEL = "[data-event-key]:not([data-event-id])"

/** Clicks the button, waits for an event key that was not on screen before. */
function timeStep(page: Page, args: { button: string; selector: string }) {
  return page.evaluate(({ button, selector }) => {
    const keys = () =>
      new Set(
        [...document.querySelectorAll<HTMLElement>(selector)].map(
          (e) => e.dataset.eventKey
        )
      )
    return new Promise<number>((resolvePromise, reject) => {
      const before = keys()
      const el = document.querySelector<HTMLElement>(button)
      if (!el) return reject(new Error(`no ${button}`))
      const t0 = performance.now()
      el.click()
      const tick = () => {
        const now = performance.now()
        for (const k of keys()) {
          if (!before.has(k)) return resolvePromise(now - t0)
        }
        if (now - t0 > 30_000)
          return reject(
            new Error(`timeout waiting for new events after ${button}`)
          )
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
  }, args)
}

/** Clicks next/previous month; ready when the title changed, no events fetch is pending and cards exist. */
function timeMonthStep(page: Page, buttonSel: string) {
  return page.evaluate(
    ({ button, month }) =>
      new Promise<number>((resolvePromise, reject) => {
        // The page-side callback is serialized by Playwright: helpers stay inside it.
        // oxlint-disable-next-line unicorn/consistent-function-scoping
        const title = () => document.querySelector("h1")?.textContent ?? ""
        const before = title()
        const el = document.querySelector<HTMLElement>(button)
        if (!el) return reject(new Error(`no ${button}`))
        const t0 = performance.now()
        el.click()
        let calm = 0
        const tick = () => {
          const now = performance.now()
          const pending = window.pendingEvents
          if (
            title() !== before &&
            pending === 0 &&
            document.querySelector(month)
          ) {
            if (++calm >= 2) return resolvePromise(now - t0)
          } else calm = 0
          if (now - t0 > 30_000)
            return reject(
              new Error(
                `timeout waiting for month after ${button} (title ${before} -> ${title()}, pending ${pending}, cards ${document.querySelectorAll(month).length}, weekBlocks ${document.querySelectorAll("[data-event-id]").length})`
              )
            )
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
    { button: buttonSel, month: MONTH_SEL }
  )
}

/** Switches to month view; ready when month cards exist and no time-grid block does. */
function timeMonthSwitch(page: Page) {
  return page.evaluate(
    ({ month, week }) =>
      new Promise<number>((resolvePromise, reject) => {
        const input = document.querySelector<HTMLInputElement>(
          'input[aria-label="Mês"]'
        )
        if (!input) return reject(new Error("no month radio"))
        const t0 = performance.now()
        input.click()
        const tick = () => {
          const now = performance.now()
          if (document.querySelector(month) && !document.querySelector(week))
            return resolvePromise(now - t0)
          if (now - t0 > 30_000)
            return reject(new Error("timeout waiting for month view"))
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
    { month: MONTH_SEL, week: WEEK_SEL }
  )
}

/** Clicks the nth visible event block; ready when the peek popup is on screen. */
async function timePeek(page: Page, index: number) {
  await page.evaluate((i) => {
    const blocks = [
      ...document.querySelectorAll<HTMLElement>("[data-event-id]"),
    ].filter((b) => {
      const r = b.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    })
    blocks[i % blocks.length]?.scrollIntoView({ block: "center" })
  }, index)
  await sleep(250)
  return page.evaluate(
    (i) =>
      new Promise<number>((resolvePromise, reject) => {
        const blocks = [
          ...document.querySelectorAll<HTMLElement>("[data-event-id]"),
        ].filter((b) => {
          const r = b.getBoundingClientRect()
          return (
            r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight
          )
        })
        const el = blocks[i % Math.max(blocks.length, 1)]
        if (!el) return reject(new Error("no visible event block"))
        const t0 = performance.now()
        el.click()
        const tick = () => {
          const now = performance.now()
          const popup = document.querySelector("[data-event-peek]")
          if (popup && popup.getBoundingClientRect().width > 0)
            return resolvePromise(now - t0)
          if (now - t0 > 30_000)
            return reject(new Error("timeout waiting for peek card"))
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
    index
  )
}

/** Escape clears the typed text first, then closes: press until it is gone. */
async function closePalette(page: Page) {
  for (let i = 0; i < 5; i++) {
    if (
      !(await page.evaluate(
        () => !!document.querySelector("[data-search-palette]")
      ))
    )
      return
    await page.keyboard.press("Escape")
    await sleep(250)
  }
}

async function timeSearch(page: Page, term: string) {
  // Palette open time: Ctrl+K until the dialog and its input exist.
  const opened = page.evaluate(
    () =>
      new Promise<number>((resolvePromise, reject) => {
        const t0 = performance.now()
        const tick = () => {
          const now = performance.now()
          const input = document.querySelector<HTMLInputElement>(
            '[data-search-palette] input[role="combobox"]'
          )
          if (input && input.getBoundingClientRect().width > 0)
            return resolvePromise(now - t0)
          if (now - t0 > 30_000)
            return reject(new Error("timeout waiting for search palette"))
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
  )
  await page.keyboard.press("Control+k")
  const openMs = await opened
  await page.waitForFunction(
    () => document.activeElement?.getAttribute("role") === "combobox",
    undefined,
    { timeout: TIMEOUT }
  )
  const folded = term
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .slice(0, 5)
  const results = page.evaluate(
    (needle) =>
      new Promise<number>((resolvePromise, reject) => {
        // oxlint-disable-next-line unicorn/consistent-function-scoping
        const fold = (s: string) =>
          s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
        const rows = () =>
          [
            ...document.querySelectorAll(
              '[data-search-palette] [role="listbox"] [role="option"]'
            ),
          ].map((e) => fold(e.textContent ?? ""))
        const before = new Set(rows().filter((t) => t.includes(needle)))
        const t0 = performance.now()
        const tick = () => {
          const now = performance.now()
          if (rows().some((t) => t.includes(needle) && !before.has(t)))
            return resolvePromise(now - t0)
          if (now - t0 > 30_000)
            return reject(new Error("timeout waiting for search rows"))
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
    folded
  )
  await page.keyboard.type(term)
  const resultsMs = await results
  await closePalette(page)
  return { openMs, resultsMs }
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

type Profile = { name: string; rate: number }

async function newPage(
  browser: Browser,
  profile: Profile,
  cookieValue: string,
  opts: { cacheDisabled: boolean }
) {
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    reducedMotion: "no-preference",
  })
  await context.addCookies([
    {
      name: "better-auth.session_token",
      value: cookieValue,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ])
  await context.addInitScript(INIT_SCRIPT)
  const page = await context.newPage()
  page.setDefaultTimeout(TIMEOUT)
  const cdp = await context.newCDPSession(page)
  await cdp.send("Network.enable")
  await cdp.send("Performance.enable")
  await cdp.send("Network.setCacheDisabled", {
    cacheDisabled: opts.cacheDisabled,
  })
  if (profile.rate !== 1)
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.rate })
  return { context, page, cdp, c: collect(page) }
}

type RunResult = {
  cold?: LoadMetrics
  warm?: LoadMetrics
  interact?: {
    paletteOpenMs: number
    searchResultsMs: number
    peekMs: number[]
    nextWeekMs: number[]
    monthSwitchMs: number
    nextMonthMs: number[]
  }
  failures: string[]
  errors: {
    failed: string[]
    badStatus: string[]
    consoleErrors: string[]
    pageErrors: string[]
  }
}

async function runOnce(
  browser: Browser,
  profile: Profile,
  cookieValue: string,
  base: string
): Promise<RunResult> {
  const result: RunResult = {
    failures: [],
    errors: { failed: [], badStatus: [], consoleErrors: [], pageErrors: [] },
  }
  const addErrors = (c: Collector) => {
    result.errors.failed.push(...c.failed)
    result.errors.badStatus.push(...c.badStatus)
    result.errors.consoleErrors.push(...c.consoleErrors)
    result.errors.pageErrors.push(...c.pageErrors)
  }

  if (ONLY.has("cold")) {
    const { context, page, cdp, c } = await newPage(
      browser,
      profile,
      cookieValue,
      { cacheDisabled: true }
    )
    try {
      await page.goto(`${base}${PATH}`, { waitUntil: "commit" })
      result.cold = await readLoad(page, cdp, c)
    } finally {
      addErrors(c)
      await context.close()
    }
  }

  if (ONLY.has("warm") || ONLY.has("interact")) {
    const { context, page, cdp, c } = await newPage(
      browser,
      profile,
      cookieValue,
      { cacheDisabled: false }
    )
    try {
      // Prime the HTTP cache, then load again from a blank page.
      await page.goto(`${base}${PATH}`, { waitUntil: "commit" })
      await page.waitForFunction(() => window.perfMarks.firstEvent !== null)
      await sleep(SETTLE_MS)
      await page.goto("about:blank")
      c.requests = 0
      c.jsRequests = 0
      await page.goto(`${base}${PATH}`, { waitUntil: "commit" })
      result.warm = await readLoad(page, cdp, c)

      if (ONLY.has("interact")) {
        // Each step is isolated: a timeout (a search that takes over 10 s and
        // is dropped by the API, say) is recorded as a failure, not a crash.
        const tryStep = async <T>(
          name: string,
          fn: () => Promise<T>
        ): Promise<T | null> => {
          try {
            return await fn()
          } catch (error) {
            const message = `${name}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`
            result.failures.push(message)
            console.log(`\n    step failed - ${message}`)
            await closePalette(page).catch(() => {})
            return null
          }
        }
        const search = await tryStep("search", () =>
          timeSearch(page, "reunião")
        )
        await closePalette(page).catch(() => {})
        const peekMs: number[] = []
        for (let i = 0; i < 3; i++) {
          const ms = await tryStep("peek", async () => {
            const t = await timePeek(page, i * 2)
            await page.keyboard.press("Escape")
            await page.waitForFunction(
              () => !document.querySelector("[data-event-peek]")
            )
            await sleep(200)
            return t
          })
          if (ms !== null) peekMs.push(ms)
        }
        const nextWeekMs: number[] = []
        for (let i = 0; i < 10; i++) {
          const ms = await tryStep("next-week", () =>
            timeStep(page, {
              button: 'fieldset button[aria-label="Próxima semana"]',
              selector: WEEK_SEL,
            })
          )
          if (ms !== null) nextWeekMs.push(ms)
          await sleep(300)
        }
        const monthSwitchMs = await tryStep("month-switch", () =>
          timeMonthSwitch(page)
        )
        await sleep(500)
        const nextMonthMs: number[] = []
        for (let i = 0; i < 5; i++) {
          const ms = await tryStep("next-month", () =>
            timeMonthStep(page, 'fieldset button[aria-label="Próximo mês"]')
          )
          if (ms !== null) nextMonthMs.push(ms)
          await sleep(400)
        }
        result.interact = {
          paletteOpenMs: search?.openMs ?? NaN,
          searchResultsMs: search?.resultsMs ?? NaN,
          peekMs,
          nextWeekMs,
          monthSwitchMs: monthSwitchMs ?? NaN,
          nextMonthMs,
        }
      }
    } finally {
      addErrors(c)
      await context.close()
    }
  }
  return result
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

const LOAD_KEYS: [keyof LoadMetrics, string, number][] = [
  ["firstEventMs", "first event visible (ms)", 0],
  ["fcpMs", "FCP (ms)", 0],
  ["lcpMs", "LCP (ms)", 0],
  ["jsEncodedKB", "JS transferred (KB)", 0],
  ["jsDecodedKB", "JS decoded (KB)", 0],
  ["requests", "requests", 0],
  ["jsRequests", "JS requests", 0],
  ["jsNetworkRequests", "JS requests on the wire", 0],
  ["longTaskTotalMs", "long tasks total (ms)", 0],
  ["longTaskBeforeEventMs", "long tasks before 1st event (ms)", 0],
  ["longTaskCount", "long task count", 0],
  ["heapUsedMB", "JS heap used (MB)", 1],
]

async function main() {
  console.log(
    `Browser perf "${LABEL}" from ${ROOT} on :${PORT}, ${RUNS} runs, profiles ${PROFILES.join(",")}`
  )
  const sessions = await createSessions(["owner"])
  const api = await startApi({ root: ROOT, port: PORT, serveWeb: true })
  const cookieValue = sessions.users.owner.cookie.split("=").slice(1).join("=")
  const browser = await chromium.launch({
    headless: !flag("headed"),
    executablePath: EXECUTABLE,
    args: ["--disable-extensions", "--no-first-run"],
  })
  const profiles: Record<string, unknown> = {}
  const output: Record<string, unknown> = {
    label: LABEL,
    root: ROOT,
    date: new Date().toISOString(),
    runs: RUNS,
    path: PATH,
    browserVersion: browser.version(),
    profiles,
  }
  const rows: string[][] = []
  try {
    for (const name of PROFILES) {
      const profile: Profile = {
        name,
        rate:
          CPU_RATE[name] ?? Number(name.replace("cpu", "").replace("x", "")),
      }
      const results: RunResult[] = []
      for (let i = 0; i < RUNS; i++) {
        process.stdout.write(`  [${name}] run ${i + 1}/${RUNS}... `)
        const t0 = performance.now()
        let r: RunResult
        try {
          r = await runOnce(browser, profile, cookieValue, api.baseUrl)
        } catch (error) {
          console.log(
            `FAILED: ${error instanceof Error ? error.message : String(error)}`
          )
          continue
        }
        results.push(r)
        console.log(`${((performance.now() - t0) / 1000).toFixed(1)}s`)
      }

      const summary: Record<string, Record<string, Stat>> = {}
      for (const phase of ["cold", "warm"] as const) {
        const loads = results
          .map((r) => r[phase])
          .filter((x): x is LoadMetrics => !!x)
        if (!loads.length) continue
        summary[phase] = Object.fromEntries(
          LOAD_KEYS.map(([k]) => [k, stat(loads.map((l) => l[k]))])
        )
      }
      const inter = results.map((r) => r.interact).filter((x) => !!x)
      if (inter.length) {
        summary.interact = {
          paletteOpenMs: stat(inter.map((x) => x.paletteOpenMs)),
          searchResultsMs: stat(inter.map((x) => x.searchResultsMs)),
          peekMs: stat(inter.flatMap((x) => x.peekMs)),
          nextWeekMs: stat(inter.flatMap((x) => x.nextWeekMs)),
          monthSwitchMs: stat(inter.map((x) => x.monthSwitchMs)),
          nextMonthMs: stat(inter.flatMap((x) => x.nextMonthMs)),
        }
      }
      const errors = {
        stepFailures: results.flatMap((r) => r.failures),
        failedRequests: results.flatMap((r) => r.errors.failed),
        badStatus: results.flatMap((r) => r.errors.badStatus),
        consoleErrors: results.flatMap((r) => r.errors.consoleErrors),
        pageErrors: results.flatMap((r) => r.errors.pageErrors),
      }
      profiles[name] = {
        cpuThrottle: profile.rate,
        summary,
        errors,
        runs: results,
      }

      for (const phase of ["cold", "warm"] as const) {
        for (const [k, label, d] of LOAD_KEYS) {
          const s = summary[phase]?.[k]
          if (s)
            rows.push([
              name,
              `${phase}: ${label}`,
              formatNumber(s.median, d),
              formatNumber(s.p90, d),
              String(s.n),
            ])
        }
      }
      for (const [k, label] of [
        ["paletteOpenMs", "palette open (Ctrl+K)"],
        ["searchResultsMs", "search 'reunião' -> rows"],
        ["peekMs", "open event peek"],
        ["nextWeekMs", "next week (x10)"],
        ["monthSwitchMs", "switch to month"],
        ["nextMonthMs", "next month (x5)"],
      ] as const) {
        const s = summary.interact?.[k]
        if (s)
          rows.push([
            name,
            `ux: ${label}`,
            formatNumber(s.median),
            formatNumber(s.p90),
            String(s.n),
          ])
      }
      rows.push([
        name,
        "errors (console/page/failed/4xx+)",
        `${errors.consoleErrors.length}/${errors.pageErrors.length}/${errors.failedRequests.length}/${errors.badStatus.length}`,
        "",
        "",
      ])
      rows.push([
        name,
        "step failures (timeouts)",
        String(errors.stepFailures.length),
        "",
        "",
      ])
    }
  } finally {
    await browser.close()
    await api.stop()
    await sessions.cleanup()
  }

  mkdirSync(RESULTS_DIR, { recursive: true })
  const file = join(RESULTS_DIR, `browser-${LABEL}.json`)
  writeFileSync(file, `${JSON.stringify(output, null, 2)}\n`)

  const widths = [0, 1, 2, 3, 4].map((i) =>
    Math.max(
      ...rows.map((r) => r[i].length),
      ["profile", "metric", "median", "p90", "n"][i].length
    )
  )
  const line = (r: string[]) =>
    r
      .map((c, i) => (i < 2 ? c.padEnd(widths[i]) : c.padStart(widths[i])))
      .join("  ")
  console.log(`\n${line(["profile", "metric", "median", "p90", "n"])}`)
  for (const r of rows) console.log(line(r))
  console.log(`\nWrote ${file}`)
}

await main()
