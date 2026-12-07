/**
 * Data-correctness golden snapshot (GETs only, so runs are comparable).
 *
 *   bun run perf:snapshot --label baseline [--root <repo>] [--port 3200]
 *
 * Starts the API from --root against calendar_perf, fetches a fixed set of
 * read endpoints as owner, member and intern, and writes the normalized JSON
 * (object keys sorted, ARRAY ORDER KEPT as returned) to
 * perf-results/snapshots/<label>/<user>.<name>.json plus manifest.json.
 * Compare two labels with `bun run perf:compare <a> <b>`.
 */
// Requests run one after another on purpose: each one is timed on its own, the
// API's idle timeout applies per connection, and the order must stay fixed.
/* oxlint-disable eslint/no-await-in-loop */
import { createHash } from "node:crypto"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"

import {
  RESULTS_DIR,
  THIS_ROOT,
  createSessions,
  option,
  startApi,
  type PerfUserKey,
} from "./lib-server"

const ROOT = resolve(option("root", THIS_ROOT)!)
const PORT = Number(option("port", "3200"))
/** The API's clock during the snapshot (search results depend on "now"). */
const FROZEN_NOW = option("now", "2026-12-07T15:00:00.000Z")!
const LABEL = option("label", "snapshot")!
const OUT = join(RESULTS_DIR, "snapshots", LABEL)

// ---------------------------------------------------------------------------
// Windows, computed the way the web does (Monday-start, local midnights, -03:00)
// ---------------------------------------------------------------------------

const DAY = 86_400_000
const dateOf = (key: string) => new Date(`${key}T00:00:00Z`)
const keyOf = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (key: string, n: number) =>
  keyOf(new Date(dateOf(key).getTime() + n * DAY))
/** Monday on or before the date. */
function mondayOf(key: string) {
  const dow = (dateOf(key).getUTCDay() + 6) % 7
  return addDays(key, -dow)
}
const stamp = (key: string) => `${key}T00:00:00-03:00`

type Window = { name: string; from: string; to: string }

function weekWindows(): Window[] {
  return Array.from({ length: 8 }, (_, i) => {
    const from = addDays("2026-11-16", i * 7)
    return {
      name: `events-week-${i + 1}-${from}`,
      from: stamp(from),
      to: stamp(addDays(from, 7)),
    }
  })
}
/** The month view's grid: 6 Monday-start weeks starting at the 1st's week. */
function monthGrid(year: number, month: number): Window {
  const first = mondayOf(`${year}-${String(month).padStart(2, "0")}-01`)
  return {
    name: `events-month-${year}-${String(month).padStart(2, "0")}`,
    from: stamp(first),
    to: stamp(addDays(first, 42)),
  }
}
const WINDOWS: Window[] = [
  ...weekWindows(),
  monthGrid(2026, 11),
  monthGrid(2026, 12),
  monthGrid(2027, 1),
  monthGrid(2027, 2),
  {
    name: "events-day-2026-12-07",
    from: stamp("2026-12-07"),
    to: stamp("2026-12-08"),
  },
  {
    name: "events-past-week-2023-03-13",
    from: stamp("2023-03-13"),
    to: stamp("2023-03-20"),
  },
  monthGrid(2023, 9),
  monthGrid(2024, 5),
]

const SEARCHES: { name: string; q: string; limit?: number }[] = [
  { name: "reuniao-accent", q: "reunião" },
  { name: "reuniao-accent-limit200", q: "reunião", limit: 200 },
  { name: "pla", q: "pla" },
  { name: "pla-limit200", q: "pla", limit: 200 },
  { name: "three-words", q: "reunião cliente projeto" },
  { name: "a", q: "a" },
  { name: "a-limit200", q: "a", limit: 200 },
  { name: "no-match", q: "zzzzqqq" },
  { name: "accent-acao", q: "ação" },
  { name: "unaccented-reuniao", q: "reuniao" },
]

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null

/** An event row of `GET /api/spaces/events`, as far as this script reads it. */
const isEventRow = (v: unknown): v is { eventId: string; series: unknown } =>
  isRecord(v) && typeof v.eventId === "string"

/** Sorts object keys recursively; arrays keep the order the API returned. */
function normalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalize)
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, normalize(v)])
    )
  }
  return value
}

const q = encodeURIComponent

async function main() {
  console.log(`Snapshot "${LABEL}" from ${ROOT} on :${PORT}`)
  const keys: PerfUserKey[] = ["owner", "member", "intern"]
  const sessions = await createSessions(keys)
  const api = await startApi({
    root: ROOT,
    port: PORT,
    longIdleTimeout: true,
    frozenNow: FROZEN_NOW,
  })
  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(OUT, { recursive: true })

  const manifest: Record<
    string,
    {
      path: string
      status: number
      items: number | null
      sha256: string
      bytes: number
    }
  > = {}

  async function get(user: PerfUserKey, name: string, path: string) {
    const headers: Record<string, string> = {
      Cookie: sessions.users[user].cookie,
      Accept: "application/json",
    }
    if (path.startsWith("/api/spaces")) headers["x-space-id"] = sessions.spaceId
    // The API closes a connection after 10 s without bytes (Bun idleTimeout):
    // retry a few times, then record the failure itself as the response.
    let res: { status: number } = { status: 0 }
    let body: unknown = { __error: "connection closed (request took over 10s)" }
    let ms = 0
    for (let attempt = 1; attempt <= 3; attempt++) {
      const t0 = performance.now()
      try {
        const r = await fetch(`${api.baseUrl}${path}`, { headers })
        const text = await r.text()
        res = { status: r.status }
        try {
          body = JSON.parse(text)
        } catch {
          body = { __nonJson: text }
        }
        ms = performance.now() - t0
        break
      } catch {
        ms = performance.now() - t0
        console.warn(
          `  attempt ${attempt} failed after ${(ms / 1000).toFixed(1)}s: ${path.slice(0, 90)}`
        )
      }
    }
    if (ms > 3000)
      console.log(`  slow (${(ms / 1000).toFixed(1)}s): ${user} ${name}`)
    const normalized = normalize(body)
    const json = JSON.stringify(normalized, null, 1)
    const file = `${user}.${name}`
    writeFileSync(join(OUT, `${file}.json`), `${json}\n`)
    let items: number | null = null
    if (Array.isArray(body)) items = body.length
    else if (body && typeof body === "object") {
      for (const v of Object.values(body))
        if (Array.isArray(v)) {
          items = v.length
          break
        }
    }
    manifest[file] = {
      path,
      status: res.status,
      items,
      sha256: createHash("sha256").update(json).digest("hex").slice(0, 16),
      bytes: json.length,
    }
    return { status: res.status, body }
  }

  try {
    const probe = await get("owner", "probe-current", "/api/spaces/current")
    if (probe.status !== 200)
      throw new Error(`Session rejected (${probe.status})`)

    let activityIds: string[] = []

    for (const user of keys) {
      for (const w of WINDOWS) {
        const r = await get(
          user,
          w.name,
          `/api/spaces/events?from=${q(w.from)}&to=${q(w.to)}`
        )
        // Deterministic activity targets: sorted ids of the owner's first week.
        if (
          user === "owner" &&
          w.name.startsWith("events-week-1-") &&
          r.status === 200
        ) {
          // Series occurrences carry `eventId` = the master/event row id.
          const rows =
            isRecord(r.body) && Array.isArray(r.body.events)
              ? r.body.events
              : []
          const list = rows.filter(isEventRow)
          const ids = [...new Set(list.map((e) => e.eventId))].toSorted()
          const firstSeries = list
            .filter((e) => e.series)
            .map((e) => e.eventId)
            .toSorted()[0]
          const picks =
            ids.length >= 3
              ? [ids[0], ids[Math.floor(ids.length / 2)], ids.at(-1)!]
              : ids
          activityIds = [
            ...new Set([...picks, ...(firstSeries ? [firstSeries] : [])]),
          ]
        }
      }

      for (const s of SEARCHES) {
        const limit = s.limit ? `&limit=${s.limit}` : ""
        await get(
          user,
          `search-${s.name}`,
          `/api/spaces/events/search?q=${q(s.q)}${limit}`
        )
      }

      await get(user, "calendars", "/api/spaces/calendars")
      await get(user, "spaces-current", "/api/spaces/current")
      await get(user, "members", "/api/spaces/members")
      await get(user, "roles", "/api/spaces/roles")

      // Audit: the first 3 pages, following the cursor, default filters.
      let cursor: string | null = null
      for (let page = 1; page <= 3; page++) {
        const r = await get(
          user,
          `audit-page-${page}`,
          `/api/spaces/audit${cursor ? `?cursor=${q(cursor)}` : ""}`
        )
        const nextCursor = isRecord(r.body) ? r.body.nextCursor : undefined
        cursor =
          r.status === 200 && typeof nextCursor === "string" ? nextCursor : null
        if (!cursor) break
      }

      for (const [i, id] of activityIds.entries()) {
        await get(
          user,
          `activity-${i + 1}`,
          `/api/spaces/events/${q(id)}/activity`
        )
      }
    }

    writeFileSync(
      join(OUT, "manifest.json"),
      `${JSON.stringify({ label: LABEL, root: ROOT, takenAt: new Date().toISOString(), frozenNow: FROZEN_NOW, activityIds, files: manifest }, null, 1)}\n`
    )
    const statuses: Record<string, number> = {}
    for (const m of Object.values(manifest))
      statuses[m.status] = (statuses[m.status] ?? 0) + 1
    console.log(`Wrote ${Object.keys(manifest).length} files to ${OUT}`)
    console.log("Status codes:", statuses)
    const empty = Object.entries(manifest).filter(
      ([, m]) => m.status === 200 && m.items === 0
    ).length
    console.log(`${empty} responses were 200 with an empty list`)
  } finally {
    await api.stop()
    await sessions.cleanup()
  }
}

await main()
