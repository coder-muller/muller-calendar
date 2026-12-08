/**
 * Real-browser UX timing (headless Chromium via playwright-core).
 *
 *   bun run perf:browser --label baseline [--root <repo>] [--port 3200]
 *       [--runs 5] [--profiles normal,cpu4x,net,net-cpu4x]
 *       [--only cold,warm,interact] [--profile-cpu]
 *       [--h2] [--waterfall] [--headed] [--executable <path to chrome>]
 *       [--guest] [--path <url path>] [--settle <ms>]
 *
 * Starts the API from --root with WEB_DIST=<root>/apps/web/dist (the built web
 * app) against calendar_perf, and logs in as owner@perf.local by adding the
 * signed session cookie. Per profile and per run (fresh browser context each).
 * A profile is "normal", "cpu<N>x" (N x CPU throttling via CDP), "net" (100 ms
 * RTT, 10 Mbps down, 5 Mbps up, as seen over the internet; localhost hides
 * waterfalls and bytes) or both joined by a dash ("net-cpu4x"). Phases:
 *
 *   cold    cache disabled; /calendar?date=2026-12-07 (week view)
 *   warm    cache enabled, primed by a first visit, then a second load
 *   interact (on the warm page): palette open + search, event peek, next week x10,
 *            month view, next month x5
 *
 * --h2 serves the app through a local TLS + HTTP/2 reverse proxy (port+1, see
 * h2-proxy.ts) like production does; without it the local server is HTTP/1.1
 * (6 connections per host), which exaggerates the cost of many small chunks.
 *
 * Writes perf-results/browser-<label>.json and prints a median / p90 table.
 * Run it when the machine is quiet: every number is wall-clock.
 *
 * --guest measures a logged-out page (try `--guest --path /` or `--path
 * /sign-in`): no session cookie, so the page stays a guest page instead of
 * redirecting to /calendar. There is no first event to wait for, so the page
 * is "ready" at load + an LCP entry (then --settle ms more) and the
 * "before first event" numbers are taken against LCP instead (labelled
 * "before LCP"; the main-thread totals are sampled when ready, "by ready");
 * calendar-only rows (first event, events requests, event blocks) are left
 * out. `interact` is skipped. --waterfall prints the requests that started up
 * to LCP + settle. --profile-cpu stops when the page is ready.
 *
 * --profile-cpu instead records ONE cold load (cpu4x, no network throttle) with
 * the V8 sampling profiler until the first event is visible (LCP with --guest), writes
 * perf-results/cpu-<label>.cpuprofile (open it in DevTools) and prints the top
 * 25 self-time functions plus the DOM size. Function names are mapped through
 * the bundle's .map files when they exist next to the built assets (build with
 * `vite build --sourcemap hidden`).
 */
// Steps run one after another on purpose: every number is a wall-clock sample
// taken while nothing else runs in the browser.
/* oxlint-disable eslint/no-await-in-loop */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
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
import { startH2Proxy, type H2Proxy } from "./h2-proxy"

const ROOT = resolve(option("root", THIS_ROOT)!)
const PORT = Number(option("port", "3200"))
const LABEL = option("label", "baseline")!
const RUNS = Number(option("runs", "5"))
const PROFILES = option("profiles", "normal,cpu4x")!.split(",")
/** --guest: logged-out page, ready at LCP instead of the first event. */
const GUEST = flag("guest")
const ONLY = new Set(option("only", "cold,warm,interact")!.split(","))
if (GUEST && ONLY.delete("interact"))
  console.log("note: --guest skips `interact` (it needs the calendar)")
const EXECUTABLE = option("executable")
const PATH = option("path", GUEST ? "/" : "/calendar?date=2026-12-07")!
const SETTLE_MS = Number(option("settle", "1500"))
const TIMEOUT = 45_000
const PROFILE_CPU = flag("profile-cpu")
/** --h2: browse through a local TLS + HTTP/2 proxy (like production's Traefik). */
const H2 = flag("h2")
/** --waterfall: print every request of each cold load (start-end ms, KB). */
const WATERFALL = flag("waterfall")
/** "net": 100 ms RTT, ~10 Mbps down, ~5 Mbps up (bytes per second for CDP). */
const NET = {
  latency: 100,
  downloadThroughput: (10 * 1_000_000) / 8,
  uploadThroughput: (5 * 1_000_000) / 8,
}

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
    // Week blocks carry data-event-id. The month grid has none, so there its
    // cards (data-event-key) count; the week's all-day chips also carry
    // data-event-key, so they never do.
    const blocks = document.querySelector('[data-event-id]') ? '[data-event-id]' : '[data-event-key]';
    for (const el of document.querySelectorAll(blocks)) {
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

/** One request seen through CDP, times in ms since the page's time origin. */
type NetEntry = {
  url: string
  type: string
  /** Epoch seconds and CDP monotonic seconds of requestWillBeSent. */
  wall: number
  ts: number
  endTs: number
  encoded: number
  /** URL of the script or document that triggered it. */
  initiator: string
}

const isJsUrl = (url: string) => /\.m?js$/.test(new URL(url).pathname)
const isEventsUrl = (url: string) =>
  url.includes("/api/spaces/events") && !url.includes("/search")

/** Records every request of a CDP session (needs Network.enable). */
function trackNetwork(cdp: CDPSession) {
  const entries = new Map<string, NetEntry>()
  cdp.on("Network.requestWillBeSent", (e) => {
    // A redirect re-fires this with the same id: keep the first hop.
    if (entries.has(e.requestId) || e.request.url.startsWith("data:")) return
    entries.set(e.requestId, {
      url: e.request.url,
      type: e.type ?? "Other",
      wall: e.wallTime,
      ts: e.timestamp,
      endTs: NaN,
      encoded: 0,
      initiator: e.initiator.url ?? e.initiator.stack?.callFrames[0]?.url ?? "",
    })
  })
  cdp.on("Network.loadingFinished", (e) => {
    const r = entries.get(e.requestId)
    if (!r) return
    r.endTs = e.timestamp
    r.encoded = e.encodedDataLength
  })
  return { entries, reset: () => entries.clear() }
}
type NetTracker = ReturnType<typeof trackNetwork>

type NetMetrics = {
  criticalJsKB: number
  criticalJsRequests: number
  requestsBeforeEvent: number
  transferredAllKB: number
  htmlDoneMs: number
  lastJsStartMs: number
  lastJsDoneMs: number
  eventsStartMs: number
  eventsDoneMs: number
  eventsRequests: number
  waterfallDepth: number
}

/** Derives the critical-path numbers: everything that STARTED before the first event was visible. */
function netMetrics(
  tracker: NetTracker,
  timeOrigin: number,
  firstEvent: number
): NetMetrics {
  const list = [...tracker.entries.values()]
    .map((r) => {
      const start = r.wall * 1000 - timeOrigin
      return {
        url: r.url,
        type: r.type,
        initiator: r.initiator,
        encoded: r.encoded,
        start,
        end: start + (r.endTs - r.ts) * 1000,
      }
    })
    .toSorted((a, b) => a.start - b.start)
  const critical = list.filter((r) => r.start < firstEvent)
  if (WATERFALL) {
    console.log(
      GUEST
        ? `\nLCP at ${firstEvent.toFixed(0)} ms; requests up to LCP + ${SETTLE_MS} ms (start-end, KB):`
        : `\nfirst event at ${firstEvent.toFixed(0)} ms; requests (start-end, KB):`
    )
    for (const r of GUEST
      ? list.filter((x) => x.start <= firstEvent + SETTLE_MS)
      : list)
      console.log(
        `${r.start.toFixed(0).padStart(6)}-${r.end.toFixed(0).padEnd(6)} ${(r.encoded / 1024).toFixed(1).padStart(6)} ${r.type.padEnd(8)} ${new URL(r.url).pathname.replace("/assets/", "")}`
      )
  }
  const critJs = critical.filter((r) => r.type === "Script" || isJsUrl(r.url))
  const events = list.filter((r) => isEventsUrl(r.url))
  // Longest initiator chain among the critical requests: document -> script
  // -> imported chunk -> fetch. Approximate (initiators are the script that
  // called fetch/import, not always the one that gated it), but it shows
  // whether the page loads in rounds.
  const byUrl = new Map<string, number>()
  for (const [i, r] of critical.entries())
    if (!byUrl.has(r.url)) byUrl.set(r.url, i)
  const depths: number[] = []
  const depthOf = (i: number, seen = new Set<number>()): number => {
    const known = depths[i]
    if (known !== undefined) return known
    seen.add(i)
    const parent = byUrl.get(critical[i].initiator)
    const d =
      parent === undefined || parent === i || seen.has(parent)
        ? 1
        : 1 + depthOf(parent, seen)
    depths[i] = d
    return d
  }
  let depth = 0
  for (let i = 0; i < critical.length; i++) depth = Math.max(depth, depthOf(i))
  return {
    criticalJsKB: critJs.reduce((a, r) => a + r.encoded, 0) / 1024,
    criticalJsRequests: critJs.length,
    requestsBeforeEvent: critical.length,
    transferredAllKB: list.reduce((a, r) => a + r.encoded, 0) / 1024,
    htmlDoneMs: list.find((r) => r.type === "Document")?.end ?? NaN,
    lastJsStartMs: Math.max(...critJs.map((r) => r.start)),
    lastJsDoneMs: Math.max(...critJs.map((r) => r.end)),
    eventsStartMs: events[0]?.start ?? NaN,
    eventsDoneMs: events[0]?.end ?? NaN,
    eventsRequests: events.length,
    waterfallDepth: depth,
  }
}

type LoadMetrics = NetMetrics & {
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
  /** Browser main-thread time up to the first event (CDP Performance domain). */
  scriptMs: number
  layoutMs: number
  styleMs: number
  taskMs: number
  domNodes: number
  mainDomNodes: number
  eventBlocks: number
}

/** Ready: the first event is visible (guest: loaded and an LCP entry exists). */
function waitReady(page: Page) {
  return page.waitForFunction(
    (guest) =>
      guest
        ? document.readyState === "complete" && window.perfMarks.lcp !== null
        : window.perfMarks.firstEvent !== null,
    GUEST,
    { timeout: TIMEOUT }
  )
}

/** DOM size, read in the page: whole document, <main>, and week event blocks. */
function readDom(page: Page) {
  return page.evaluate(() => ({
    domNodes: document.querySelectorAll("*").length,
    mainDomNodes: (
      document.querySelector("main") ?? document.body
    ).querySelectorAll("*").length,
    eventBlocks: document.querySelectorAll(
      document.querySelector("[data-event-id]")
        ? "[data-event-id]"
        : "[data-event-key]"
    ).length,
  }))
}

async function readLoad(
  page: Page,
  cdp: CDPSession,
  c: Collector,
  net: NetTracker
): Promise<LoadMetrics> {
  await waitReady(page)
  // Main-thread time spent so far (cumulative seconds), taken at the first event
  // (guest: once loaded with an LCP entry).
  const atEvent = (await cdp.send("Performance.getMetrics")).metrics
  const at = (name: string) =>
    (atEvent.find((m) => m.name === name)?.value ?? NaN) * 1000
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
      timeOrigin: performance.timeOrigin,
      encoded: res.reduce((a, e) => a + e.transferSize, 0),
      decoded: res.reduce((a, e) => a + e.decodedBodySize, 0),
      jsNetwork: res.filter((e) => e.transferSize > 0).length,
    }
  })
  const dom = await readDom(page)
  await cdp.send("HeapProfiler.collectGarbage")
  const metrics = (await cdp.send("Performance.getMetrics")).metrics
  const heap = metrics.find((m) => m.name === "JSHeapUsedSize")?.value ?? NaN
  const lt = data.perf.longTasks
  // Guest pages have no events: everything "before first event" uses LCP.
  const firstEvent = (GUEST ? data.perf.lcp : data.perf.firstEvent) ?? NaN
  return {
    ...netMetrics(net, data.timeOrigin, firstEvent),
    ...dom,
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
    scriptMs: at("ScriptDuration"),
    layoutMs: at("LayoutDuration"),
    styleMs: at("RecalcStyleDuration"),
    taskMs: at("TaskDuration"),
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

type Profile = { name: string; rate: number; net: boolean }

/** "normal", "cpu4x", "net", "net-cpu4x". */
function parseProfile(name: string): Profile {
  let rate = 1
  let net = false
  for (const part of name.split("-")) {
    if (part === "net") net = true
    else if (part !== "normal") {
      const n = /^cpu(\d+(?:\.\d+)?)x$/.exec(part)
      if (!n) throw new Error(`Unknown profile "${name}"`)
      rate = Number(n[1])
    }
  }
  return { name, rate, net }
}

async function newPage(
  browser: Browser,
  profile: Profile,
  cookieValue: string | null,
  opts: { cacheDisabled: boolean }
) {
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    reducedMotion: "no-preference",
    ignoreHTTPSErrors: H2,
  })
  if (cookieValue !== null)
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
  if (profile.net)
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      ...NET,
    })
  return { context, page, cdp, c: collect(page), net: trackNetwork(cdp) }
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
  cookieValue: string | null,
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
    const { context, page, cdp, c, net } = await newPage(
      browser,
      profile,
      cookieValue,
      { cacheDisabled: true }
    )
    try {
      await page.goto(`${base}${PATH}`, { waitUntil: "commit" })
      result.cold = await readLoad(page, cdp, c, net)
    } finally {
      addErrors(c)
      await context.close()
    }
  }

  if (ONLY.has("warm") || ONLY.has("interact")) {
    const { context, page, cdp, c, net } = await newPage(
      browser,
      profile,
      cookieValue,
      { cacheDisabled: false }
    )
    try {
      // Prime the HTTP cache, then load again from a blank page.
      await page.goto(`${base}${PATH}`, { waitUntil: "commit" })
      await waitReady(page)
      await sleep(SETTLE_MS)
      await page.goto("about:blank")
      c.requests = 0
      c.jsRequests = 0
      net.reset()
      await page.goto(`${base}${PATH}`, { waitUntil: "commit" })
      result.warm = await readLoad(page, cdp, c, net)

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

const ALL_LOAD_KEYS: [keyof LoadMetrics, string, number][] = [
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
  ["criticalJsKB", "critical JS transferred (KB)", 0],
  ["criticalJsRequests", "critical JS requests", 0],
  ["requestsBeforeEvent", "requests started before 1st event", 0],
  ["transferredAllKB", "all bytes transferred (KB)", 0],
  ["htmlDoneMs", "HTML received (ms)", 0],
  ["lastJsStartMs", "last critical JS request started (ms)", 0],
  ["lastJsDoneMs", "last critical JS received (ms)", 0],
  ["eventsStartMs", "events request started (ms)", 0],
  ["eventsDoneMs", "events response done (ms)", 0],
  ["eventsRequests", "events requests", 0],
  ["waterfallDepth", "waterfall depth (chain)", 0],
  ["scriptMs", "main thread: script by 1st event (ms)", 0],
  ["layoutMs", "main thread: layout by 1st event (ms)", 0],
  ["styleMs", "main thread: style recalc by 1st event (ms)", 0],
  ["taskMs", "main thread: all tasks by 1st event (ms)", 0],
  ["domNodes", "DOM nodes", 0],
  ["mainDomNodes", "DOM nodes in <main>", 0],
  ["eventBlocks", "event blocks", 0],
]

/** Calendar-only rows a guest page cannot have. */
const CALENDAR_ONLY = new Set<keyof LoadMetrics>([
  "firstEventMs",
  "eventsStartMs",
  "eventsDoneMs",
  "eventsRequests",
  "eventBlocks",
])
/**
 * For guests, rows against the first event become rows against LCP, except
 * the main-thread totals: those are sampled when the page is ready (loaded
 * with an LCP entry), which can be later than LCP itself.
 */
const toLcpLabel = (label: string) =>
  label
    .replace("before 1st event", "before LCP")
    .replace("by 1st event", "by ready (load + LCP)")
    .replace("before first event", "before LCP")
const LOAD_KEYS: [keyof LoadMetrics, string, number][] = GUEST
  ? ALL_LOAD_KEYS.filter(([k]) => !CALENDAR_ONLY.has(k)).map(([k, l, d]) => [
      k,
      toLcpLabel(l),
      d,
    ])
  : ALL_LOAD_KEYS

// ---------------------------------------------------------------------------
// CPU profile of one cold load
// ---------------------------------------------------------------------------

type CpuNode = {
  id: number
  callFrame: {
    functionName: string
    url: string
    lineNumber: number
    columnNumber: number
  }
}
type CpuProfile = {
  nodes: CpuNode[]
  samples: number[]
  timeDeltas: number[]
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

/** Decodes one source map segment (base64 VLQ fields). */
function decodeVlq(segment: string) {
  const out: number[] = []
  let value = 0
  let shift = 0
  for (const ch of segment) {
    const digit = B64.indexOf(ch)
    value += (digit & 31) << shift
    if (digit & 32) shift += 5
    else {
      out.push(value & 1 ? -(value >> 1) : value >> 1)
      value = 0
      shift = 0
    }
  }
  return out
}

type SourceMap = {
  sources: string[]
  names: string[]
  /** Per generated line: [genCol, source, line, col, name | -1]. */
  lines: number[][][]
}

function loadSourceMap(file: string): SourceMap | null {
  if (!existsSync(file)) return null
  const raw: { sources: string[]; names: string[]; mappings: string } =
    JSON.parse(readFileSync(file, "utf8"))
  let source = 0
  let line = 0
  let col = 0
  let name = 0
  const lines = raw.mappings.split(";").map((lineText) => {
    let genCol = 0
    const segments: number[][] = []
    for (const seg of lineText ? lineText.split(",") : []) {
      const f = decodeVlq(seg)
      genCol += f[0]
      if (f.length < 4) continue
      source += f[1]
      line += f[2]
      col += f[3]
      if (f.length > 4) name += f[4]
      segments.push([genCol, source, line, col, f.length > 4 ? name : -1])
    }
    return segments
  })
  return { sources: raw.sources, names: raw.names, lines }
}

/** Original position of a generated (0-based) line/column, or null. */
function originalPosition(map: SourceMap, line: number, column: number) {
  const segments = map.lines[line] ?? []
  let lo = 0
  let hi = segments.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (segments[mid][0] <= column) {
      found = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  if (found < 0) return null
  const [, source, srcLine, srcCol, name] = segments[found]
  return {
    file: map.sources[source].replace(/^(\.\.\/)+/, ""),
    line: srcLine + 1,
    column: srcCol + 1,
    name: name >= 0 ? map.names[name] : undefined,
  }
}

/** Records one cold load at cpu4x until the first event is visible. */
async function profileCpu(
  browser: Browser,
  cookieValue: string | null,
  base: string
) {
  const profile = parseProfile("cpu4x")
  const { context, page, cdp, c, net } = await newPage(
    browser,
    profile,
    cookieValue,
    { cacheDisabled: true }
  )
  try {
    await cdp.send("Profiler.enable")
    await cdp.send("Profiler.setSamplingInterval", { interval: 100 })
    await cdp.send("Profiler.start")
    await page.goto(`${base}${PATH}`, { waitUntil: "commit" })
    await waitReady(page)
    const { profile: recorded } = await cdp.send("Profiler.stop")
    const cpu: CpuProfile = {
      nodes: recorded.nodes,
      samples: recorded.samples ?? [],
      timeDeltas: recorded.timeDeltas ?? [],
    }
    const marks = await page.evaluate(
      (guest) => ({
        firstEvent: guest ? window.perfMarks.lcp : window.perfMarks.firstEvent,
        timeOrigin: performance.timeOrigin,
      }),
      GUEST
    )
    const dom = await readDom(page)
    const netStats = netMetrics(net, marks.timeOrigin, marks.firstEvent ?? NaN)
    return { cpu, marks, dom, netStats, requests: c.requests }
  } finally {
    await context.close()
  }
}

const fmtMs = (us: number) => (us / 1000).toFixed(1).padStart(8)

function reportCpuProfile(
  cpu: CpuProfile,
  distAssets: string,
  firstEvent: number | null
) {
  // Sample i lasts until sample i + 1 (timeDeltas[i + 1]).
  const nodes = new Map(cpu.nodes.map((n) => [n.id, n]))
  const selfUs = new Map<number, number>()
  for (const [i, id] of cpu.samples.entries()) {
    selfUs.set(id, (selfUs.get(id) ?? 0) + (cpu.timeDeltas[i + 1] ?? 0))
  }
  const maps = new Map<string, SourceMap | null>()
  const mapFor = (url: string) => {
    if (!url) return null
    const base = new URL(url).pathname.split("/").pop()!
    if (!maps.has(base)) {
      maps.set(base, loadSourceMap(join(distAssets, `${base}.map`)))
    }
    return maps.get(base)!
  }
  type Row = { label: string; where: string; us: number; script: string }
  const rows = new Map<string, Row>()
  let idleUs = 0
  let totalUs = 0
  for (const [id, us] of selfUs) {
    const { callFrame: f } = nodes.get(id)!
    if (f.functionName === "(idle)") {
      idleUs += us
      continue
    }
    totalUs += us
    const script = f.url ? new URL(f.url).pathname.split("/").pop()! : ""
    const original = f.url
      ? mapFor(f.url) &&
        originalPosition(mapFor(f.url)!, f.lineNumber, f.columnNumber)
      : null
    const name = f.functionName || "(anonymous)"
    const label =
      original?.name && original.name !== name
        ? `${name} = ${original.name}`
        : name
    const where = original
      ? `${original.file}:${original.line}`
      : f.url
        ? `${script}:${f.lineNumber + 1}:${f.columnNumber + 1}`
        : f.functionName.startsWith("(")
          ? ""
          : "(no url: native or injected probe)"
    const key = `${label}|${where}`
    const row = rows.get(key) ?? { label, where, us: 0, script }
    row.us += us
    rows.set(key, row)
  }
  const sorted = [...rows.values()].toSorted((a, b) => b.us - a.us)
  const pct = (us: number) => ((us / totalUs) * 100).toFixed(1).padStart(5)
  console.log(
    `\nCPU profile: ${(totalUs / 1000).toFixed(0)} ms busy (+ ${(idleUs / 1000).toFixed(0)} ms idle), ${GUEST ? "LCP" : "first event"} at ${formatNumber(firstEvent ?? NaN)} ms, sourcemaps ${[...maps.values()].some(Boolean) ? "found" : "not found"}`
  )
  console.log(
    "\nTop 25 self-time functions (cpu4x)\n      ms      %  function  @ location"
  )
  for (const r of sorted.slice(0, 25)) {
    console.log(
      `${fmtMs(r.us)}  ${pct(r.us)}  ${r.label}  @ ${r.where || "(native)"}`
    )
  }
  const perScript = new Map<string, number>()
  for (const r of sorted) {
    const key = r.script || r.label
    perScript.set(key, (perScript.get(key) ?? 0) + r.us)
  }
  console.log("\nSelf time by script (top 12)\n      ms      %  script")
  for (const [name, us] of [...perScript]
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, 12)) {
    console.log(`${fmtMs(us)}  ${pct(us)}  ${name}`)
  }
}

async function runProfileCpu(
  browser: Browser,
  cookieValue: string | null,
  base: string
) {
  console.log("  profiling one cold load at cpu4x...")
  const { cpu, marks, dom, netStats, requests } = await profileCpu(
    browser,
    cookieValue,
    base
  )
  mkdirSync(RESULTS_DIR, { recursive: true })
  const file = join(RESULTS_DIR, `cpu-${LABEL}.cpuprofile`)
  writeFileSync(file, JSON.stringify(cpu))
  reportCpuProfile(cpu, join(ROOT, "apps/web/dist/assets"), marks.firstEvent)
  console.log(
    `\nDOM after load: ${dom.domNodes} nodes total, ${dom.mainDomNodes} in <main>${GUEST ? "" : `, ${dom.eventBlocks} event blocks`} (${requests} requests, critical JS ${formatNumber(netStats.criticalJsKB)} KB in ${netStats.criticalJsRequests} requests)`
  )
  console.log(`\nWrote ${file}`)
}

async function main() {
  console.log(
    `Browser perf "${LABEL}" from ${ROOT} on :${PORT}, ${RUNS} runs, profiles ${PROFILES.join(",")}`
  )
  // A guest has no session: the page must not redirect to /calendar.
  const sessions = GUEST ? null : await createSessions(["owner"])
  const api = await startApi({ root: ROOT, port: PORT, serveWeb: true })
  const cookieValue =
    sessions?.users.owner.cookie.split("=").slice(1).join("=") ?? null
  // Cookies ignore ports, so the one set for "localhost" serves the https
  // origin too (better-auth's cookie has no __Secure- prefix: the API's own
  // BETTER_AUTH_URL stays http).
  let h2: H2Proxy | null = null
  if (H2) h2 = await startH2Proxy({ port: PORT + 1, target: PORT })
  const origin = h2?.origin ?? api.baseUrl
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
    guest: GUEST,
    browserVersion: browser.version(),
    profiles,
  }
  const rows: string[][] = []
  if (PROFILE_CPU) {
    try {
      await runProfileCpu(browser, cookieValue, origin)
    } finally {
      await browser.close()
      await h2?.stop()
      await api.stop()
      await sessions?.cleanup()
    }
    return
  }
  try {
    for (const name of PROFILES) {
      const profile = parseProfile(name)
      const results: RunResult[] = []
      for (let i = 0; i < RUNS; i++) {
        process.stdout.write(`  [${name}] run ${i + 1}/${RUNS}... `)
        const t0 = performance.now()
        let r: RunResult
        try {
          r = await runOnce(browser, profile, cookieValue, origin)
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
        networkThrottle: profile.net ? NET : null,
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
    await h2?.stop()
    await api.stop()
    await sessions?.cleanup()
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
