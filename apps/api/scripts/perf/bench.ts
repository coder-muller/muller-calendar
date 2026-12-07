/**
 * API benchmark against the seeded `calendar_perf` database.
 *
 *   bun run perf:bench [--label baseline] [--iterations 60] [--writes 25]
 *                      [--only <text>] [--skip-queries] [--skip-concurrency]
 *
 * Pass 1 measures latency with the API talking straight to Postgres. Pass 2
 * starts a second API behind a counting TCP proxy to learn how many SQL
 * statements each request runs (see README.md).
 */
// Requests run one after another on purpose: each sample is timed on its own
// while the API is otherwise idle, and writes must not overlap.
/* oxlint-disable eslint/no-await-in-loop */
import http from "node:http"
import net from "node:net"
import { mkdirSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { brotliDecompressSync, gunzipSync } from "node:zlib"

import postgres from "postgres"

import { createSession, perfDatabaseUrl, type PerfSession } from "./session"

const HARNESS_ROOT = resolve(import.meta.dir, "../..")
const RESULTS_DIR = resolve(HARNESS_ROOT, "../../perf-results")
/** The checkout whose API is benchmarked (`--root <repo>`, default: this one). */
const API_ROOT = process.argv.includes("--root")
  ? resolve(process.argv[process.argv.indexOf("--root") + 1] ?? "", "apps/api")
  : HARNESS_ROOT

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

function option(name: string, fallback?: string) {
  const args = process.argv.slice(2)
  const i = args.indexOf(`--${name}`)
  if (i >= 0) return args[i + 1] ?? "true"
  const eq = args.find((a) => a.startsWith(`--${name}=`))
  return eq ? eq.slice(name.length + 3) : fallback
}
const flag = (name: string) => process.argv.slice(2).includes(`--${name}`)

const LABEL = option("label", "baseline")!
const ITERATIONS = Number(option("iterations", "60"))
const WRITE_ITERATIONS = Number(option("writes", "25"))
const ONLY = option("only")
const WARMUP = 5
const CLIENTS = 20
const REQUESTS_PER_CLIENT = 30
const PORT = 3100
const QUERY_PORT = 3101
const PROXY_PORT = 15433
const BROWSER_ENCODING = "gzip, deflate, br"

// ---------------------------------------------------------------------------
// Small stats helpers
// ---------------------------------------------------------------------------

function percentile(sorted: number[], p: number) {
  if (sorted.length === 0) return NaN
  return sorted[
    Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))
  ]
}
function summarize(samples: number[]) {
  const sorted = samples.toSorted((a, b) => a - b)
  const sum = sorted.reduce((a, b) => a + b, 0)
  return {
    n: sorted.length,
    min: sorted[0] ?? NaN,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    mean: sorted.length ? sum / sorted.length : NaN,
    max: sorted.at(-1) ?? NaN,
  }
}
type Summary = ReturnType<typeof summarize>
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const kb = (n: number | null) => (n === null ? "-" : (n / 1024).toFixed(1))
const fmt = (n: number, digits = 1) =>
  Number.isFinite(n) ? n.toFixed(digits) : "-"

// ---------------------------------------------------------------------------
// HTTP client (node:http, so compressed bodies stay compressed and countable)
// ---------------------------------------------------------------------------

type Res = {
  status: number
  headers: http.IncomingHttpHeaders
  body: Buffer
  ms: number
}

class Client {
  private readonly agent = new http.Agent({ keepAlive: true, maxSockets: 64 })
  constructor(
    private readonly port: number,
    private readonly spaceId: string
  ) {}

  request(
    method: string,
    path: string,
    user: PerfSession,
    options: { encoding?: string; body?: unknown } = {}
  ): Promise<Res> {
    const payload =
      options.body === undefined ? undefined : JSON.stringify(options.body)
    const headers: Record<string, string> = {
      Cookie: user.cookie,
      "Accept-Encoding": options.encoding ?? BROWSER_ENCODING,
      Accept: "application/json",
    }
    if (path.startsWith("/api/spaces")) headers["x-space-id"] = this.spaceId
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json"
      headers["Content-Length"] = String(Buffer.byteLength(payload))
    }
    return new Promise((resolvePromise) => {
      const t0 = performance.now()
      const req = http.request(
        {
          host: "127.0.0.1",
          port: this.port,
          method,
          path,
          headers,
          agent: this.agent,
        },
        (res) => {
          const chunks: Buffer[] = []
          res.on("data", (chunk: Buffer) => chunks.push(chunk))
          res.on("end", () =>
            resolvePromise({
              status: res.statusCode ?? 0,
              headers: res.headers,
              body: Buffer.concat(chunks),
              ms: performance.now() - t0,
            })
          )
          res.on("error", () =>
            resolvePromise({
              status: 0,
              headers: {},
              body: Buffer.alloc(0),
              ms: performance.now() - t0,
            })
          )
        }
      )
      // A dropped connection (the API's 10s idle timeout) counts as status 0.
      req.on("error", () =>
        resolvePromise({
          status: 0,
          headers: {},
          body: Buffer.alloc(0),
          ms: performance.now() - t0,
        })
      )
      if (payload !== undefined) req.write(payload)
      req.end()
    })
  }

  close() {
    this.agent.destroy()
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null

/** `event.id` of a create response (`{ event: { id } }`), if there is one. */
function createdEventId(body: unknown): string | undefined {
  const event = isRecord(body) ? body.event : undefined
  const id = isRecord(event) ? event.id : undefined
  return typeof id === "string" ? id : undefined
}

/** Decoded JSON of a response (whatever its Content-Encoding). */
function jsonOf(res: Res): unknown {
  const encoding = res.headers["content-encoding"]
  const raw =
    encoding === "br"
      ? brotliDecompressSync(res.body)
      : encoding === "gzip"
        ? gunzipSync(res.body)
        : res.body
  try {
    return JSON.parse(raw.toString("utf8"))
  } catch {
    return null
  }
}

/** Size of the first array in a JSON object: events, calendars, entries... */
function itemsOf(value: unknown): number | null {
  if (Array.isArray(value)) return value.length
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) if (Array.isArray(v)) return v.length
  }
  return null
}

// ---------------------------------------------------------------------------
// API process
// ---------------------------------------------------------------------------

function psRss(pid: number) {
  const out = Bun.spawnSync(["ps", "-o", "rss=", "-p", String(pid)])
    .stdout.toString()
    .trim()
  return Number(out) / 1024 // MB
}

type ApiProcess = {
  pid: number
  stop: () => Promise<void>
  rss: { start: number; peak: number; end: number }
  sampler: { stop: () => void }
}

async function startApi(
  port: number,
  databaseUrl: string
): Promise<ApiProcess> {
  const child = Bun.spawn(["bun", "--env-file=../../.env", "src/index.ts"], {
    cwd: API_ROOT,
    env: {
      ...process.env,
      NODE_ENV: "development",
      PORT: String(port),
      DATABASE_URL: databaseUrl,
      BETTER_AUTH_URL: `http://localhost:${port}`,
      EMAIL_DELIVERY: "console",
    },
    stdout: "ignore",
    stderr: "inherit",
  })
  const deadline = Date.now() + 40_000
  for (;;) {
    if (child.exitCode !== null)
      throw new Error(`API exited early (${child.exitCode})`)
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`)
      if (res.ok) break
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) {
      child.kill()
      throw new Error("API did not become ready in 40s")
    }
    await sleep(150)
  }
  await sleep(300)
  const rss = { start: psRss(child.pid), peak: 0, end: 0 }
  rss.peak = rss.start
  const timer = setInterval(() => {
    rss.peak = Math.max(rss.peak, psRss(child.pid))
  }, 1000)
  return {
    pid: child.pid,
    rss,
    sampler: { stop: () => clearInterval(timer) },
    stop: async () => {
      clearInterval(timer)
      child.kill()
      await child.exited
    },
  }
}

// ---------------------------------------------------------------------------
// Counting Postgres proxy (pass 2)
// ---------------------------------------------------------------------------

type QueryStats = {
  statements: number
  txControl: number
  texts: Map<string, number>
}

const TX_CONTROL = /^(begin|commit|rollback|savepoint|release)\b/i

/** Reads the frontend half of the wire protocol and counts executed statements. */
class FrontendParser {
  private buf = Buffer.alloc(0)
  private started = false
  private readonly prepared = new Map<string, string>()
  constructor(private readonly stats: QueryStats) {}

  feed(chunk: Buffer) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk
    for (;;) {
      if (!this.started) {
        if (this.buf.length < 8) return
        const len = this.buf.readInt32BE(0)
        if (this.buf.length < len) return
        // An SSLRequest is followed by the real startup packet.
        if (!(len === 8 && this.buf.readInt32BE(4) === 80_877_103))
          this.started = true
        this.buf = this.buf.subarray(len)
        continue
      }
      if (this.buf.length < 5) return
      const type = String.fromCharCode(this.buf[0])
      const len = this.buf.readInt32BE(1)
      if (this.buf.length < 1 + len) return
      this.handle(type, this.buf.subarray(5, 1 + len))
      this.buf = this.buf.subarray(1 + len)
    }
  }

  private cstring(body: Buffer, from: number) {
    const end = body.indexOf(0, from)
    return { text: body.toString("utf8", from, end), next: end + 1 }
  }

  private count(query: string | undefined) {
    if (query === undefined) return
    const normalized = query.replace(/\s+/g, " ").trim()
    if (TX_CONTROL.test(normalized)) {
      this.stats.txControl++
      return
    }
    this.stats.statements++
    const key =
      normalized.length > 140 ? `${normalized.slice(0, 140)}...` : normalized
    this.stats.texts.set(key, (this.stats.texts.get(key) ?? 0) + 1)
  }

  private handle(type: string, body: Buffer) {
    if (type === "P") {
      const name = this.cstring(body, 0)
      const query = this.cstring(body, name.next)
      this.prepared.set(name.text, query.text)
    } else if (type === "B") {
      const portal = this.cstring(body, 0)
      const statement = this.cstring(body, portal.next)
      this.count(this.prepared.get(statement.text))
    } else if (type === "Q") {
      this.count(this.cstring(body, 0).text)
    }
  }
}

function startProxy(target: { host: string; port: number }) {
  const stats: QueryStats = { statements: 0, txControl: 0, texts: new Map() }
  const server = net.createServer((client) => {
    const upstream = net.connect(target.port, target.host)
    const parser = new FrontendParser(stats)
    client.on("data", (chunk) => parser.feed(chunk))
    client.pipe(upstream)
    upstream.pipe(client)
    const close = () => {
      client.destroy()
      upstream.destroy()
    }
    client.on("error", close)
    upstream.on("error", close)
    client.on("close", close)
    upstream.on("close", close)
  })
  return new Promise<{ stats: QueryStats; close: () => void }>((res) => {
    server.listen(PROXY_PORT, "127.0.0.1", () =>
      res({ stats, close: () => server.close() })
    )
  })
}

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

type UserKey = "owner" | "member" | "intern"
type ReadScenario = {
  name: string
  user: UserKey
  path: string
  encoding?: string
  /** Also measure the three encodings' sizes (default true). */
  sizes?: boolean
  expect?: number
}

const q = encodeURIComponent
const WEEK = `from=${q("2026-12-07T00:00:00-03:00")}&to=${q("2026-12-14T00:00:00-03:00")}`
const MONTH = `from=${q("2026-11-30T00:00:00-03:00")}&to=${q("2027-01-11T00:00:00-03:00")}`

function readScenarios(hotEventId: string): ReadScenario[] {
  const events = "/api/spaces/events"
  return [
    { name: "events week (owner)", user: "owner", path: `${events}?${WEEK}` },
    { name: "events week (member)", user: "member", path: `${events}?${WEEK}` },
    { name: "events week (intern)", user: "intern", path: `${events}?${WEEK}` },
    { name: "events month (owner)", user: "owner", path: `${events}?${MONTH}` },
    {
      name: "events month (member)",
      user: "member",
      path: `${events}?${MONTH}`,
    },
    {
      name: "events month (intern)",
      user: "intern",
      path: `${events}?${MONTH}`,
    },
    {
      name: "events week (owner, identity)",
      user: "owner",
      path: `${events}?${WEEK}`,
      encoding: "identity",
      sizes: false,
    },
    {
      name: "events month (owner, identity)",
      user: "owner",
      path: `${events}?${MONTH}`,
      encoding: "identity",
      sizes: false,
    },
    {
      name: "search q=reunião (owner)",
      user: "owner",
      path: `${events}/search?q=${q("reunião")}`,
    },
    {
      name: "search q=reunião (intern)",
      user: "intern",
      path: `${events}/search?q=${q("reunião")}`,
    },
    {
      name: "search q=pla (owner)",
      user: "owner",
      path: `${events}/search?q=${q("pla")}`,
    },
    {
      name: "search 3 words (owner)",
      user: "owner",
      path: `${events}/search?q=${q("reunião planejamento produto")}`,
    },
    { name: "calendars (owner)", user: "owner", path: "/api/spaces/calendars" },
    {
      name: "calendars (intern)",
      user: "intern",
      path: "/api/spaces/calendars",
    },
    {
      name: "spaces/current (owner)",
      user: "owner",
      path: "/api/spaces/current",
    },
    {
      name: "spaces/current (member)",
      user: "member",
      path: "/api/spaces/current",
    },
    { name: "members (owner)", user: "owner", path: "/api/spaces/members" },
    { name: "members (member)", user: "member", path: "/api/spaces/members" },
    { name: "members (intern)", user: "intern", path: "/api/spaces/members" },
    {
      name: "audit first page (owner)",
      user: "owner",
      path: "/api/spaces/audit",
    },
    {
      name: "event activity (owner)",
      user: "owner",
      path: `${events}/${hotEventId}/activity`,
    },
    {
      name: "event activity (intern)",
      user: "intern",
      path: `${events}/${hotEventId}/activity`,
    },
    {
      name: "auth get-session (owner)",
      user: "owner",
      path: "/api/auth/get-session",
    },
    { name: "me (owner)", user: "owner", path: "/api/me" },
  ].filter((s) => !ONLY || s.name.toLowerCase().includes(ONLY.toLowerCase()))
}

type EndpointResult = {
  name: string
  user: string
  method: string
  path: string
  status: number
  statuses: Record<string, number>
  items: number | null
  latencyMs: Summary
  bytes: { identity: number | null; br: number | null; gzip: number | null }
  queriesPerRequest?: number
  txControlPerRequest?: number
  topQueries?: { sql: string; perRequest: number }[]
}

type Ctx = {
  api: ApiProcess
  client: Client
  users: Record<UserKey, PerfSession>
  spaceId: string
}

async function measureRead(ctx: Ctx, s: ReadScenario): Promise<EndpointResult> {
  const user = ctx.users[s.user]
  // A very slow endpoint (seconds) is sampled less, or the run would take hours.
  const first = await ctx.client.request("GET", s.path, user, {
    encoding: s.encoding,
  })
  const slow = first.ms > 5000 ? 5 : first.ms > 1000 ? 10 : null
  const warm = slow === null ? WARMUP - 1 : 0
  const runs = slow === null ? ITERATIONS : Math.min(ITERATIONS, slow)
  for (let i = 0; i < warm; i++)
    await ctx.client.request("GET", s.path, user, { encoding: s.encoding })
  const samples: number[] = []
  const statuses: Record<string, number> = {}
  for (let i = 0; i < runs; i++) {
    const res = await ctx.client.request("GET", s.path, user, {
      encoding: s.encoding,
    })
    statuses[res.status] = (statuses[res.status] ?? 0) + 1
    samples.push(res.ms)
  }
  const bytes: EndpointResult["bytes"] = {
    identity: null,
    br: null,
    gzip: null,
  }
  let items: number | null = null
  let status = 0
  if (s.sizes !== false) {
    for (const encoding of ["identity", "br", "gzip"] as const) {
      const res = await ctx.client.request("GET", s.path, user, { encoding })
      bytes[encoding] = res.body.length
      status = res.status
      if (encoding === "identity") items = itemsOf(jsonOf(res))
    }
  } else {
    const res = await ctx.client.request("GET", s.path, user, {
      encoding: s.encoding,
    })
    bytes.identity = res.body.length
    status = res.status
    items = itemsOf(jsonOf(res))
  }
  return {
    name: s.name,
    user: s.user,
    method: "GET",
    path: s.path,
    status,
    statuses,
    items,
    latencyMs: summarize(samples),
    bytes,
  }
}

// ----- writes ---------------------------------------------------------------

type WriteTargets = {
  eventId: string
  originalBody: Record<string, unknown>
  calendarId: string
}

async function loadWriteTargets(
  sql: postgres.Sql,
  spaceId: string
): Promise<WriteTargets> {
  const [row] = await sql<
    {
      id: string
      calendar_id: string
      title: string
      description: string | null
      links: string[]
      starts_at: Date
      ends_at: Date
    }[]
  >`
    select e.id, e.calendar_id, e.title, e.description, e.links, e.starts_at, e.ends_at
    from events e join calendars c on c.id = e.calendar_id
    where e.organization_id = ${spaceId} and e.recurrence is null and e.series_id is null
      and not e.all_day and c.visibility = 'space' and c.kind = 'standard'
      and e.starts_at >= '2026-12-08T12:00:00Z' and e.starts_at < '2026-12-09T12:00:00Z'
    order by e.starts_at limit 1`
  if (!row) throw new Error("No event to update; is the seed complete?")
  const [cal] = await sql<{ id: string }[]>`
    select id from calendars where organization_id = ${spaceId} and name = 'Geral'`
  return {
    eventId: row.id,
    calendarId: cal.id,
    originalBody: {
      calendarId: row.calendar_id,
      title: row.title,
      description: row.description ?? undefined,
      allDay: false,
      start: row.starts_at.toISOString(),
      end: row.ends_at.toISOString(),
      links: row.links,
    },
  }
}

type WriteHooks = {
  before?: () => void
  after?: (op: string) => Promise<void> | void
}

/** Runs one write; waits out the per-user rate limit (120/min) when it hits it. */
async function writeOnce(
  ctx: Ctx,
  method: string,
  path: string,
  user: PerfSession,
  body: unknown,
  hooks: WriteHooks
) {
  for (;;) {
    hooks.before?.()
    const res = await ctx.client.request(method, path, user, { body })
    if (res.status === 429) {
      const wait = Number(res.headers["retry-after"] ?? 5)
      console.log(`    rate limited, waiting ${wait}s`)
      await sleep(wait * 1000 + 200)
      continue
    }
    return res
  }
}

async function measureWrites(
  ctx: Ctx,
  targets: WriteTargets,
  iterations: number,
  warmup: number,
  hooks: WriteHooks = {}
) {
  const put: number[] = []
  const post: number[] = []
  const del: number[] = []
  const statuses: Record<string, Record<string, number>> = {
    PUT: {},
    POST: {},
    DELETE: {},
  }
  const count = (op: string, status: number) => {
    statuses[op][status] = (statuses[op][status] ?? 0) + 1
  }
  const createBody = (i: number) => ({
    calendarId: targets.calendarId,
    title: `Reunião de perf ${i}`,
    description: "Evento criado pelo benchmark.",
    allDay: false,
    start: "2026-12-09T15:00:00.000Z",
    end: "2026-12-09T16:00:00.000Z",
    links: [],
  })
  for (let i = 0; i < warmup + iterations; i++) {
    const measured = i >= warmup
    const updated = await writeOnce(
      ctx,
      "PUT",
      `/api/spaces/events/${targets.eventId}`,
      ctx.users.owner,
      {
        ...targets.originalBody,
        title: `${String(targets.originalBody.title)} [perf ${i}]`,
      },
      hooks
    )
    await hooks.after?.("PUT")
    if (measured) {
      put.push(updated.ms)
      count("PUT", updated.status)
    }

    const created = await writeOnce(
      ctx,
      "POST",
      "/api/spaces/events",
      ctx.users.member,
      createBody(i),
      hooks
    )
    await hooks.after?.("POST")
    if (measured) {
      post.push(created.ms)
      count("POST", created.status)
    }
    const id = createdEventId(jsonOf(created))
    if (id) {
      const removed = await writeOnce(
        ctx,
        "DELETE",
        `/api/spaces/events/${id}`,
        ctx.users.member,
        undefined,
        hooks
      )
      await hooks.after?.("DELETE")
      if (measured) {
        del.push(removed.ms)
        count("DELETE", removed.status)
      }
    }
  }
  // Put the title back.
  await writeOnce(
    ctx,
    "PUT",
    `/api/spaces/events/${targets.eventId}`,
    ctx.users.owner,
    targets.originalBody,
    {}
  )
  return { put, post, del, statuses }
}

// ----- concurrency ----------------------------------------------------------

type ConcurrencyResult = {
  name: string
  clients: number
  requestsPerClient: number
  totalRequests: number
  wallMs: number
  reqPerSec: number
  errors: number
  latencyMs: Summary
}

async function measureConcurrency(
  ctx: Ctx,
  s: ReadScenario
): Promise<ConcurrencyResult> {
  const user = ctx.users[s.user]
  await Promise.all(
    Array.from({ length: CLIENTS }, () =>
      ctx.client.request("GET", s.path, user)
    )
  )
  const latencies: number[] = []
  let errors = 0
  const t0 = performance.now()
  await Promise.all(
    Array.from({ length: CLIENTS }, async () => {
      for (let i = 0; i < REQUESTS_PER_CLIENT; i++) {
        const res = await ctx.client.request("GET", s.path, user)
        if (res.status !== 200) errors++
        latencies.push(res.ms)
      }
    })
  )
  const wallMs = performance.now() - t0
  const total = CLIENTS * REQUESTS_PER_CLIENT
  return {
    name: s.name,
    clients: CLIENTS,
    requestsPerClient: REQUESTS_PER_CLIENT,
    totalRequests: total,
    wallMs,
    reqPerSec: total / (wallMs / 1000),
    errors,
    latencyMs: summarize(latencies),
  }
}

// ---------------------------------------------------------------------------
// Pass 2: statements per request
// ---------------------------------------------------------------------------

const QUERY_SAMPLES = 5

async function measureQueries(
  sql: postgres.Sql,
  perfUrl: string,
  users: Record<UserKey, () => Promise<PerfSession>>,
  spaceId: string,
  scenarios: ReadScenario[],
  targets: WriteTargets
) {
  const target = new URL(perfUrl)
  const proxy = await startProxy({
    host: target.hostname,
    port: Number(target.port || 5432),
  })
  const proxied = new URL(perfUrl)
  proxied.port = String(PROXY_PORT)
  proxied.hostname = "127.0.0.1"
  const api = await startApi(QUERY_PORT, proxied.toString())
  const client = new Client(QUERY_PORT, spaceId)
  const sessions = {
    owner: await users.owner(),
    member: await users.member(),
    intern: await users.intern(),
  }
  const ctx: Ctx = { api, client, users: sessions, spaceId }
  const out = new Map<
    string,
    {
      perRequest: number
      txControl: number
      top: { sql: string; perRequest: number }[]
    }
  >()

  const snapshot = () => ({
    s: proxy.stats.statements,
    t: proxy.stats.txControl,
    texts: new Map(proxy.stats.texts),
  })
  const diff = (before: ReturnType<typeof snapshot>, samples: number) => {
    const top = [...proxy.stats.texts]
      .map(([text, n]) => ({
        sql: text,
        perRequest: (n - (before.texts.get(text) ?? 0)) / samples,
      }))
      .filter((row) => row.perRequest > 0)
      .toSorted((a, b) => b.perRequest - a.perRequest)
      .slice(0, 12)
    return {
      perRequest: (proxy.stats.statements - before.s) / samples,
      txControl: (proxy.stats.txControl - before.t) / samples,
      top,
    }
  }

  try {
    for (const s of scenarios) {
      const user = sessions[s.user]
      const first = await client.request("GET", s.path, user, {
        encoding: s.encoding,
      })
      const slow = first.ms > 1000
      for (let i = 0; i < (slow ? 0 : 2); i++)
        await client.request("GET", s.path, user, { encoding: s.encoding })
      await sleep(150)
      const before = snapshot()
      const samples = first.ms > 5000 ? 1 : slow ? 2 : QUERY_SAMPLES
      for (let i = 0; i < samples; i++) {
        await client.request("GET", s.path, user, { encoding: s.encoding })
        await sleep(60)
      }
      out.set(s.name, diff(before, samples))
    }
    // Writes: one op at a time, counting what each one runs.
    if (
      !ONLY ||
      "write".includes(ONLY.toLowerCase()) ||
      ONLY.toLowerCase().includes("write")
    ) {
      const perOp = new Map<
        string,
        { sum: number; tx: number; n: number; texts: Map<string, number> }
      >()
      let before = snapshot()
      await measureWrites(ctx, targets, QUERY_SAMPLES, 2, {
        before: () => {
          before = snapshot()
        },
        after: async (op) => {
          await sleep(120)
          const entry = perOp.get(op) ?? {
            sum: 0,
            tx: 0,
            n: 0,
            texts: new Map(),
          }
          entry.sum += proxy.stats.statements - before.s
          entry.tx += proxy.stats.txControl - before.t
          entry.n++
          for (const [text, n] of proxy.stats.texts) {
            const d = n - (before.texts.get(text) ?? 0)
            if (d > 0) entry.texts.set(text, (entry.texts.get(text) ?? 0) + d)
          }
          perOp.set(op, entry)
        },
      })
      for (const [op, e] of perOp) {
        out.set(`write ${op}`, {
          perRequest: e.sum / e.n,
          txControl: e.tx / e.n,
          top: [...e.texts]
            .map(([sqlText, n]) => ({ sql: sqlText, perRequest: n / e.n }))
            .toSorted((a, b) => b.perRequest - a.perRequest)
            .slice(0, 12),
        })
      }
    }
  } finally {
    client.close()
    await api.stop()
    proxy.close()
  }
  return out
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const perfUrl = perfDatabaseUrl()
  const sql = postgres(perfUrl, { max: 2, onnotice: () => {} })
  const [space] = await sql<
    { id: string }[]
  >`select id from organizations where slug = 'perf'`
  if (!space) throw new Error("Run `bun run perf:seed` first")
  const spaceId = space.id

  const [hot] = await sql<{ event_id: string; n: number }[]>`
    select event_id, count(*)::int as n from event_activity
    where organization_id = ${spaceId} group by event_id order by n desc limit 1`
  const targets = await loadWriteTargets(sql, spaceId)
  const counts = await sql<
    { events: number; activity: number; audit: number }[]
  >`
    select (select count(*) from events where organization_id = ${spaceId})::int as events,
           (select count(*) from event_activity where organization_id = ${spaceId})::int as activity,
           (select count(*) from audit_log where organization_id = ${spaceId})::int as audit`
  console.log(
    `Perf space ${spaceId}: ${counts[0].events} events, ${counts[0].activity} activity, ${counts[0].audit} audit rows; hottest event has ${hot.n} history rows`
  )

  const makeUsers = {
    owner: () => createSession(sql, "owner@perf.local"),
    member: () => createSession(sql, "member@perf.local"),
    intern: () => createSession(sql, "intern@perf.local"),
  }
  const users = {
    owner: await makeUsers.owner(),
    member: await makeUsers.member(),
    intern: await makeUsers.intern(),
  }

  // Sanity: the cookie must be accepted.
  console.log(`Starting API on :${PORT}...`)
  const api = await startApi(PORT, perfUrl)
  const client = new Client(PORT, spaceId)
  const ctx: Ctx = { api, client, users, spaceId }
  const scenarios = readScenarios(hot.event_id)
  const results: EndpointResult[] = []
  const concurrency: ConcurrencyResult[] = []
  let writeResults: Record<string, unknown> = {}
  let rss = { start: 0, afterBenchmarks: 0, peak: 0 }

  try {
    const probe = await client.request(
      "GET",
      "/api/spaces/current",
      users.owner
    )
    if (probe.status !== 200)
      throw new Error(
        `Session cookie rejected: HTTP ${probe.status} ${probe.body.toString().slice(0, 200)}`
      )
    console.log("Session cookie accepted (GET /api/spaces/current -> 200)\n")

    for (const s of scenarios) {
      const r = await measureRead(ctx, s)
      results.push(r)
      console.log(
        `  ${s.name.padEnd(36)} HTTP ${r.status}  items ${String(r.items ?? "-").padStart(5)}  p50 ${fmt(r.latencyMs.p50).padStart(7)}  p95 ${fmt(r.latencyMs.p95).padStart(7)}  max ${fmt(r.latencyMs.max).padStart(7)} ms`
      )
    }

    if (!ONLY || "write".includes(ONLY.toLowerCase())) {
      console.log(`\n  writes (${WRITE_ITERATIONS} iterations)...`)
      const w = await measureWrites(ctx, targets, WRITE_ITERATIONS, WARMUP)
      const defs = [
        ["PUT", "write PUT event title (owner)", w.put],
        ["POST", "write POST create event (member)", w.post],
        ["DELETE", "write DELETE event (member)", w.del],
      ] as const
      for (const [op, name, samples] of defs) {
        const statuses = w.statuses[op]
        const status = Number(
          Object.keys(statuses).toSorted(
            (a, b) => statuses[b] - statuses[a]
          )[0] ?? 0
        )
        results.push({
          name,
          user: op === "PUT" ? "owner" : "member",
          method: op,
          path: "/api/spaces/events",
          status,
          statuses,
          items: null,
          latencyMs: summarize(samples),
          bytes: { identity: null, br: null, gzip: null },
        })
        const r = results.at(-1)!
        console.log(
          `  ${name.padEnd(36)} HTTP ${r.status}  p50 ${fmt(r.latencyMs.p50).padStart(7)}  p95 ${fmt(r.latencyMs.p95).padStart(7)}  max ${fmt(r.latencyMs.max).padStart(7)} ms`
        )
      }
      writeResults = { iterations: WRITE_ITERATIONS }
    }

    if (!flag("skip-concurrency")) {
      console.log(
        `\n  concurrency: ${CLIENTS} clients x ${REQUESTS_PER_CLIENT} requests`
      )
      for (const s of scenarios.filter(
        (x) =>
          x.name === "events week (owner)" || x.name === "events month (owner)"
      )) {
        const c = await measureConcurrency(ctx, s)
        concurrency.push(c)
        console.log(
          `  ${c.name.padEnd(36)} ${fmt(c.reqPerSec)} req/s  p50 ${fmt(c.latencyMs.p50)}  p95 ${fmt(c.latencyMs.p95)}  p99 ${fmt(c.latencyMs.p99)}  max ${fmt(c.latencyMs.max)} ms  errors ${c.errors}`
        )
      }
    }
    api.rss.end = psRss(api.pid)
    rss = {
      start: api.rss.start,
      afterBenchmarks: api.rss.end,
      peak: Math.max(api.rss.peak, api.rss.end),
    }
  } finally {
    client.close()
    await api.stop()
  }

  const save = () => {
    mkdirSync(RESULTS_DIR, { recursive: true })
    const file = join(RESULTS_DIR, `${LABEL}.json`)
    writeFileSync(
      file,
      JSON.stringify(
        {
          label: LABEL,
          date: new Date().toISOString(),
          bun: Bun.version,
          config: {
            iterations: ITERATIONS,
            warmup: WARMUP,
            writeIterations: WRITE_ITERATIONS,
            clients: CLIENTS,
            requestsPerClient: REQUESTS_PER_CLIENT,
          },
          dataset: counts[0],
          rssMB: rss,
          endpoints: results,
          concurrency,
          writes: writeResults,
        },
        null,
        2
      )
    )
  }
  save() // pass 1 is worth keeping even if pass 2 is interrupted
  if (!flag("skip-queries")) {
    console.log(
      "\nPass 2: counting SQL statements per request (through a TCP proxy)..."
    )
    const queries = await measureQueries(
      sql,
      perfUrl,
      makeUsers,
      spaceId,
      scenarios,
      targets
    )
    for (const r of results) {
      const found =
        queries.get(r.name) ??
        (r.method !== "GET" ? queries.get(`write ${r.method}`) : undefined)
      if (found) {
        r.queriesPerRequest = found.perRequest
        r.txControlPerRequest = found.txControl
        r.topQueries = found.top
      }
    }
  }

  await sql.end()

  // ----- output -------------------------------------------------------------
  const header = [
    "endpoint",
    "HTTP",
    "items",
    "p50",
    "p95",
    "p99",
    "mean",
    "max",
    "raw KB",
    "br KB",
    "gz KB",
    "SQL/req",
  ]
  const rows = results.map((r) => [
    r.name,
    String(r.status),
    r.items === null ? "-" : String(r.items),
    fmt(r.latencyMs.p50),
    fmt(r.latencyMs.p95),
    fmt(r.latencyMs.p99),
    fmt(r.latencyMs.mean),
    fmt(r.latencyMs.max),
    kb(r.bytes.identity),
    kb(r.bytes.br),
    kb(r.bytes.gzip),
    r.queriesPerRequest === undefined ? "-" : fmt(r.queriesPerRequest),
  ])
  const widths = header.map((h, i) =>
    Math.max(h.length, ...rows.map((row) => row[i].length))
  )
  const line = (cells: string[]) =>
    cells
      .map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i])))
      .join("  ")
  console.log(
    `\nLabel: ${LABEL}   iterations: ${ITERATIONS}   latency in ms (browser-like Accept-Encoding)\n`
  )
  console.log(line(header))
  console.log(widths.map((w) => "-".repeat(w)).join("  "))
  for (const row of rows) console.log(line(row))
  if (concurrency.length) {
    console.log("\nConcurrency")
    for (const c of concurrency) {
      console.log(
        `  ${c.name}: ${fmt(c.reqPerSec)} req/s, p50 ${fmt(c.latencyMs.p50)} p95 ${fmt(c.latencyMs.p95)} p99 ${fmt(c.latencyMs.p99)} max ${fmt(c.latencyMs.max)} ms, errors ${c.errors}`
      )
    }
  }
  console.log(
    `\nAPI RSS (MB): start ${fmt(rss.start)}, after benchmarks ${fmt(rss.afterBenchmarks)}, peak ${fmt(rss.peak)}`
  )

  save()
  console.log(`\nWrote ${join(RESULTS_DIR, `${LABEL}.json`)}`)
}

await main()
