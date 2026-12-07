/**
 * Building blocks of the end-to-end suite: the step recorder (assertions,
 * console / page / network error capture, screenshots), the API client used to
 * verify data and seed fixtures, and the browser contexts (fixed clock, light
 * theme, no animations).
 */
/* oxlint-disable unicorn/consistent-function-scoping, unicorn/prefer-add-event-listener, typescript/no-unsafe-type-assertion, typescript/no-unnecessary-boolean-literal-compare, eslint/no-await-in-loop */
// Steps and polling loops wait on one thing at a time on purpose.
import { mkdirSync, rmSync } from "node:fs"
import { join } from "node:path"

import type { Browser, BrowserContext, Page } from "playwright-core"

import type { PerfUserKey } from "../lib-server"

/** The instant every page believes it is (before it loads). */
export const FIXED_NOW = "2026-12-07T15:00:00-03:00"
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export type Viewport = { width: number; height: number }
export const DESKTOP: Viewport = { width: 1440, height: 900 }
export const PHONE: Viewport = { width: 390, height: 844 }

// ---------------------------------------------------------------------------
// Step recorder
// ---------------------------------------------------------------------------

export type StepResult = {
  id: string
  name: string
  status: "pass" | "fail"
  durationMs: number
  error?: string
  consoleErrors: string[]
  pageErrors: string[]
  failedRequests: string[]
  /** 4xx/5xx responses that were not declared with `allow`. */
  badStatus: string[]
  /** Declared (intentional) 4xx seen, for the record. */
  allowedStatus: string[]
  screenshots: string[]
  /** Observed values, diffed between runs by `perf:e2e-compare`. */
  data: Record<string, unknown>
}

type Allowed = { status: number; url: RegExp }

/** `--only 05,11`: run just the steps whose id starts with one of these. */
let only: string[] | null = null
export function onlySteps(prefixes: string[] | undefined) {
  only = prefixes?.length ? prefixes : null
}

/** What the page-level listeners write into: swapped by `runStep`. */
let current: StepResult | null = null
let currentAllowed: Allowed[] = []

const KNOWN_PAGES = new WeakSet<Page>()
const pending = new WeakMap<Page, { n: number }>()

/** Starts recording errors and in-flight fetches of a page. */
export function attach(page: Page, tag: string) {
  if (KNOWN_PAGES.has(page)) return
  KNOWN_PAGES.add(page)
  const counter = { n: 0 }
  pending.set(page, counter)
  const isFetch = (type: string, url: string) =>
    (type === "fetch" || type === "xhr") && !url.includes("/realtime")
  const note = (list: "consoleErrors" | "pageErrors", text: string) =>
    current?.[list].push(`[${tag}] ${text}`)
  page.on("request", (req) => {
    if (isFetch(req.resourceType(), req.url())) counter.n++
  })
  page.on("requestfinished", (req) => {
    if (isFetch(req.resourceType(), req.url())) counter.n--
  })
  page.on("requestfailed", (req) => {
    const failure = req.failure()?.errorText ?? "failed"
    if (isFetch(req.resourceType(), req.url())) counter.n--
    // Navigations and unmounts abort in-flight fetches and the SSE stream.
    if (failure.includes("ERR_ABORTED")) return
    current?.failedRequests.push(
      `[${tag}] ${req.method()} ${req.url()} ${failure}`
    )
  })
  page.on("response", (res) => {
    const status = res.status()
    if (status < 400) return
    const line = `[${tag}] ${status} ${res.request().method()} ${res.url()}`
    if (
      currentAllowed.some((a) => a.status === status && a.url.test(res.url()))
    )
      current?.allowedStatus.push(line)
    else current?.badStatus.push(line)
  })
  page.on("console", (msg) => {
    if (msg.type() === "error") note("consoleErrors", msg.text().slice(0, 400))
  })
  page.on("pageerror", (err) => note("pageErrors", String(err).slice(0, 400)))
}

/** Waits until the page has been quiet (no fetch in flight) for `quietMs`. */
async function networkQuiet(page: Page, quietMs = 250, timeout = 15_000) {
  const counter = pending.get(page)
  if (!counter) return
  const deadline = Date.now() + timeout
  let quietSince = 0
  while (Date.now() < deadline) {
    if (counter.n <= 0) {
      quietSince ||= Date.now()
      if (Date.now() - quietSince >= quietMs) return
    } else quietSince = 0
    await sleep(50)
  }
}

/** Hides what changes by itself between two runs of the same screen. */
const SHOT_STYLE = `
  [data-sonner-toaster], [data-sonner-toast] { visibility: hidden !important; }
  *, *::before, *::after { caret-color: transparent !important; }
`

export type Step = {
  id: string
  /** Declares an intentional 4xx: it is not an error. */
  allow: (status: number, url: RegExp) => void
  data: (key: string, value: unknown) => void
  ok: (condition: unknown, message: string) => asserts condition
  eq: (actual: unknown, expected: unknown, message: string) => void
  /** Settles the page, then writes `<step>[--name].png`. */
  shot: (
    page: Page,
    name?: string,
    options?: { mask?: string[]; fullPage?: boolean; keepMouse?: boolean }
  ) => Promise<void>
  pages: Page[]
}

export type Suite = {
  results: StepResult[]
  shotDir: string
}

export function createSuite(shotDir: string): Suite {
  rmSync(shotDir, { recursive: true, force: true })
  mkdirSync(shotDir, { recursive: true })
  return { results: [], shotDir }
}

/** Runs one step: errors, failed assertions and stray 4xx all fail it. */
export async function runStep(
  suite: Suite,
  id: string,
  name: string,
  pages: Page[],
  body: (step: Step) => Promise<void>
) {
  if (only && !only.some((p) => id.startsWith(p))) return
  const started = Date.now()
  const result: StepResult = {
    id,
    name,
    status: "pass",
    durationMs: 0,
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    badStatus: [],
    allowedStatus: [],
    screenshots: [],
    data: {},
  }
  current = result
  currentAllowed = []
  const step: Step = {
    id,
    pages,
    allow: (status, url) => currentAllowed.push({ status, url }),
    data: (key, value) => {
      result.data[key] = value
    },
    ok: (condition, message) => {
      if (!condition) throw new Error(`assertion failed: ${message}`)
    },
    eq: (actual, expected, message) => {
      if (JSON.stringify(actual) !== JSON.stringify(expected))
        throw new Error(
          `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
        )
    },
    shot: async (page, shotName, options) => {
      await settleForShot(page, options?.keepMouse)
      const file = `${id}${shotName ? `--${shotName}` : ""}.png`
      await page.screenshot({
        path: join(suite.shotDir, file),
        animations: "disabled",
        caret: "hide",
        scale: "css",
        style: SHOT_STYLE,
        fullPage: options?.fullPage ?? false,
        mask: (options?.mask ?? []).map((s) => page.locator(s)),
        maskColor: "#ff00ff",
      })
      result.screenshots.push(file)
    },
  }
  try {
    await body(step)
  } catch (error) {
    result.status = "fail"
    result.error = error instanceof Error ? error.message : String(error)
    for (const [i, page] of pages.entries()) {
      try {
        const file = `${id}--FAIL${pages.length > 1 ? i : ""}.png`
        await page.screenshot({
          path: join(suite.shotDir, file),
          animations: "disabled",
          timeout: 5000,
        })
        result.screenshots.push(file)
      } catch {
        // the page may be gone
      }
    }
  }
  // Late errors (a request failing right after the last assertion).
  await sleep(150)
  if (
    result.consoleErrors.length ||
    result.pageErrors.length ||
    result.failedRequests.length ||
    result.badStatus.length
  ) {
    result.status = "fail"
    result.error ??= "console / page / network errors"
  }
  result.durationMs = Date.now() - started
  current = null
  currentAllowed = []
  suite.results.push(result)
  const mark = result.status === "pass" ? "PASS" : "FAIL"
  console.log(
    `${mark} ${id} ${name} (${(result.durationMs / 1000).toFixed(1)}s)`
  )
  if (result.status === "fail") {
    console.log(`     ${result.error}`)
    for (const e of result.consoleErrors) console.log(`     console: ${e}`)
    for (const e of result.pageErrors) console.log(`     pageerror: ${e}`)
    for (const e of result.failedRequests) console.log(`     failed: ${e}`)
    for (const e of result.badStatus) console.log(`     status: ${e}`)
  }
}

/** The page is as still as it gets: fonts, fetches, two frames, no hover. */
export async function settleForShot(page: Page, keepMouse = false) {
  await networkQuiet(page)
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        void document.fonts.ready.then(() =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
      })
  )
  const touch = await page.evaluate(
    () => matchMedia("(pointer: coarse)").matches
  )
  // A neutral spot of the header: no row, block or button is hovered.
  if (!touch && !keepMouse) await page.mouse.move(720, 24)
  await sleep(120)
  await networkQuiet(page, 100)
}

// ---------------------------------------------------------------------------
// Browser contexts
// ---------------------------------------------------------------------------

export type Login = {
  key: PerfUserKey
  cookie: string
  spaceId: string
}

/** A fresh context for a user: signed cookie, fixed clock, light theme. */
export async function openContext(
  browser: Browser,
  baseUrl: string,
  login: Login,
  viewport: Viewport,
  options: { touch?: boolean } = {}
): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    reducedMotion: "reduce",
    colorScheme: "light",
    acceptDownloads: true,
    ...(options.touch ? { hasTouch: true, isMobile: true } : {}),
  })
  await context.addCookies([
    {
      name: "better-auth.session_token",
      value: login.cookie.slice(login.cookie.indexOf("=") + 1),
      url: baseUrl,
      httpOnly: true,
      sameSite: "Lax",
    },
  ])
  await context.addInitScript(() => {
    try {
      localStorage.setItem("theme", "light")
    } catch {
      // storage can be blocked
    }
  })
  // Only Date is fixed: timers keep running, so the app behaves normally.
  await context.clock.setFixedTime(new Date(FIXED_NOW))
  return context
}

export async function openPage(
  context: BrowserContext,
  tag: string
): Promise<Page> {
  const page = await context.newPage()
  page.setDefaultTimeout(20_000)
  attach(page, tag)
  return page
}

// ---------------------------------------------------------------------------
// API client (verifies persisted data, seeds fixtures)
// ---------------------------------------------------------------------------

export type ApiEvent = {
  id: string
  eventId: string
  calendarId: string
  title: string
  allDay: boolean
  start: string
  end: string
  canEdit: boolean
  canDelete: boolean
  series: unknown
}

/** The week every step works in (Sunday to Saturday). */
export const WEEK_DAYS = [
  "2026-12-06",
  "2026-12-07",
  "2026-12-08",
  "2026-12-09",
  "2026-12-10",
  "2026-12-11",
  "2026-12-12",
]

export type Api = ReturnType<typeof apiClient>

export function apiClient(baseUrl: string, login: Login) {
  async function call(
    path: string,
    init: { method?: string; body?: unknown; spaceId?: string } = {}
  ) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: init.method ?? "GET",
      headers: {
        cookie: login.cookie,
        "x-space-id": init.spaceId ?? login.spaceId,
        origin: baseUrl,
        ...(init.body === undefined
          ? {}
          : { "content-type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
    const text = await res.text()
    let json: unknown = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = text
    }
    return { status: res.status, json }
  }
  const asRecord = (v: unknown) => (v ?? {}) as Record<string, unknown>

  return {
    call,
    async events(from: string, to: string, spaceId?: string) {
      const res = await call(
        `/api/spaces/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        { spaceId }
      )
      if (res.status !== 200) throw new Error(`events ${res.status}`)
      return (asRecord(res.json).events ?? []) as ApiEvent[]
    },
    /**
     * Events whose title starts with `prefix`, on those days (default: the
     * test week). One window per day: the API caps what a wide window returns.
     */
    async byTitle(prefix: string, days: string[] = WEEK_DAYS) {
      const found: ApiEvent[] = []
      for (const day of days) {
        const next = new Date(`${day}T12:00:00Z`)
        next.setUTCDate(next.getUTCDate() + 1)
        const rows = await this.events(
          `${day}T00:00:00-03:00`,
          `${next.toISOString().slice(0, 10)}T00:00:00-03:00`
        )
        found.push(...rows.filter((e) => e.title.startsWith(prefix)))
      }
      // A multi-day event shows on each window it touches.
      return [...new Map(found.map((e) => [e.id, e])).values()].toSorted(
        (a, b) => a.start.localeCompare(b.start)
      )
    },
    async calendars() {
      const res = await call("/api/spaces/calendars")
      return (asRecord(res.json).calendars ?? res.json) as {
        id: string
        name: string
        kind?: string
        access?: string
      }[]
    },
    async createEvent(input: {
      calendarId: string
      title: string
      start: string
      end: string
      recurrence?: unknown
      timeZone?: string
    }) {
      const res = await call("/api/spaces/events", {
        method: "POST",
        body: { allDay: false, ...input },
      })
      if (res.status !== 200 && res.status !== 201)
        throw new Error(`create ${res.status} ${JSON.stringify(res.json)}`)
      return res.json
    },
    async activity(eventId: string) {
      return call(`/api/spaces/events/${encodeURIComponent(eventId)}/activity`)
    },
  }
}

/** Polls until `fn` returns a truthy value (or throws the last reason). */
export async function until<T>(
  what: string,
  fn: () => Promise<T | null | undefined | false>,
  timeout = 10_000
): Promise<T> {
  const deadline = Date.now() + timeout
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`)
    await sleep(150)
  }
}

// ---------------------------------------------------------------------------
// Time-grid geometry (desktop: --hour is 56px)
// ---------------------------------------------------------------------------

export const HOUR_PX = 56

/**
 * Waits until the grid's scroller stops moving (the app scrolls it by itself
 * after the first paint): a drag started during that jump goes astray.
 */
export async function settleGridScroll(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const column = document.querySelector("div[data-day]")
        let node: HTMLElement | null = column as HTMLElement | null
        while (node && node.scrollHeight <= node.clientHeight + 2)
          node = node.parentElement
        if (!node) return resolve()
        const scroller = node
        let last = -1
        let still = 0
        const started = performance.now()
        const tick = () => {
          if (scroller.scrollTop === last) still++
          else {
            still = 0
            last = scroller.scrollTop
          }
          if (still >= 8 || performance.now() - started > 5000) resolve()
          else setTimeout(tick, 50)
        }
        tick()
      })
  )
}

/** Scrolls the grid so that `minutes` of the day sits at the top (any pointer type). */
export async function scrollGrid(page: Page, minutes: number) {
  await settleGridScroll(page)
  await page.evaluate((m) => {
    const column = document.querySelector("div[data-day]")
    let node: HTMLElement | null = column as HTMLElement | null
    while (node && node.scrollHeight <= node.clientHeight + 2)
      node = node.parentElement
    // One hour in px: --hour is 56px with a mouse, 52px on a touch screen.
    const hour = column
      ? Number.parseFloat(
          getComputedStyle(column).getPropertyValue("--hour")
        ) || 56
      : 56
    if (node) node.scrollTop = (m / 60) * hour
  }, minutes)
  await settleGridScroll(page)
}

/** The page point of a day column at a minute of the day (grid must be scrolled). */
export async function slotPoint(page: Page, day: string, minute: number) {
  const box = await page.locator(`div[data-day="${day}"]`).boundingBox()
  if (!box) throw new Error(`no column for ${day}`)
  return {
    x: box.x + box.width / 2,
    y: box.y + (minute / 60) * HOUR_PX,
    width: box.width,
  }
}

/** Local (-03:00) wall time as an ISO instant. */
export const at = (day: string, hhmm: string) => `${day}T${hhmm}:00-03:00`

/** The same instant in `HH:MM` local time. */
export function localTime(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  })
}
export function localDay(iso: string) {
  return new Date(iso).toLocaleDateString("sv-SE", {
    timeZone: "America/Sao_Paulo",
  })
}

/** An event block of the grid by (prefix of) title. */
export const block = (page: Page, title: string) =>
  page.locator("[data-event-id]", { hasText: title })
