import { sql } from "drizzle-orm"

import { getDb } from "../db"
import {
  activityWindow,
  ACTIVITY_KINDS,
  kindOfDomain,
  type ActivityKind,
  type ActivityRange,
  type ActivityUnit,
} from "./activity-range"

/**
 * How much the spaces did over a period, from their audit log, counted and
 * nothing else: no space, person, title or action detail ever leaves here.
 */
export type ActivityReport = {
  range: ActivityRange
  unit: ActivityUnit
  /** Bucket starts (ms); a bucket ends where the next starts, the last at `end`. */
  starts: number[]
  end: number
  /** Per bucket; `null` for a bucket that has not started yet. */
  counts: (number | null)[]
  /** The period before, bucket by bucket (a month may be a day shorter). */
  previous: number[]
  total: number
  /** The period before, up to the same point of it. */
  previousTotal: number
  /** Distinct spaces with any entry in the period. */
  spaces: number
  /** Distinct people with any entry in the period. */
  people: number
  kinds: { kind: ActivityKind; count: number }[]
  now: number
}

/** Answers this young are served again: a burst of refetches costs one query. */
const CACHE_MS = 2_000
const CACHE_LIMIT = 32

type Entry = { at: number; report: Promise<ActivityReport> }

// On globalThis so `bun --hot` keeps one cache.
const globalRef = globalThis as typeof globalThis & {
  adminActivityCache?: Map<string, Entry>
}

function cache() {
  globalRef.adminActivityCache ??= new Map()
  return globalRef.adminActivityCache
}

const iso = (ms: number) => new Date(ms).toISOString()

/** A JSON list of instants as an ordered `timestamptz[]`, built in SQL. */
const instants = (values: number[]) =>
  sql`(select array_agg(v::timestamptz order by i) from jsonb_array_elements_text(${JSON.stringify(values.map(iso))}::jsonb) with ordinality as t(v, i))`

async function query(
  range: ActivityRange,
  timeZone: string,
  now: number
): Promise<ActivityReport> {
  const db = getDb()
  const window = activityWindow(range, now, timeZone)
  const start = window.starts[0]
  const previousStart = window.previousStarts[0]
  // The same point of the period before: as far into it as now is into this
  // one, never past its end (February is shorter than March), and all of it
  // once this period is over (Mês passado against the whole month before).
  const previousCutoff =
    now >= window.end
      ? start
      : Math.min(start, previousStart + Math.max(0, now - start))
  // Contiguous: the period before ends where this one starts.
  const bounds = [...window.previousStarts, ...window.starts, window.end]

  const [bucketRows, summaryRows, kindRows] = await Promise.all([
    db.execute(sql`
      select width_bucket(created_at, ${instants(bounds)}) as bucket, count(*)::int as n
      from audit_log
      where created_at >= ${iso(previousStart)}::timestamptz
        and created_at < ${iso(window.end)}::timestamptz
      group by 1
    `),
    db.execute(sql`
      select
        count(*) filter (where created_at >= ${iso(start)}::timestamptz)::int as total,
        count(*) filter (where created_at < ${iso(previousCutoff)}::timestamptz)::int as previous_total,
        count(distinct organization_id) filter (where created_at >= ${iso(start)}::timestamptz)::int as spaces,
        count(distinct actor_id) filter (where created_at >= ${iso(start)}::timestamptz)::int as people
      from audit_log
      where created_at >= ${iso(previousStart)}::timestamptz
        and created_at < ${iso(window.end)}::timestamptz
    `),
    db.execute(sql`
      select split_part(action, '.', 1) as domain, count(*)::int as n
      from audit_log
      where created_at >= ${iso(start)}::timestamptz
        and created_at < ${iso(window.end)}::timestamptz
      group by 1
    `),
  ])

  const previousCount = window.previousStarts.length
  const previous = Array.from({ length: previousCount }, () => 0)
  const counts: (number | null)[] = window.starts.map((bucketStart) =>
    bucketStart > now ? null : 0
  )
  for (const row of bucketRows) {
    // width_bucket is 1-based; 0 and bounds.length are outside every bucket.
    const index = Number(row.bucket) - 1
    const n = Number(row.n)
    if (index < 0) continue
    if (index < previousCount) previous[index] = n
    else if (index - previousCount < counts.length) {
      counts[index - previousCount] = n
    }
  }

  const byKind = new Map<ActivityKind, number>()
  for (const row of kindRows) {
    const kind = kindOfDomain(String(row.domain))
    byKind.set(kind, (byKind.get(kind) ?? 0) + Number(row.n))
  }

  const summary = summaryRows[0] ?? {}
  return {
    range,
    unit: window.unit,
    starts: window.starts,
    end: window.end,
    counts,
    previous,
    total: Number(summary.total ?? 0),
    previousTotal: Number(summary.previous_total ?? 0),
    spaces: Number(summary.spaces ?? 0),
    people: Number(summary.people ?? 0),
    kinds: ACTIVITY_KINDS.map((kind) => ({
      kind,
      count: byKind.get(kind) ?? 0,
    })).toSorted((a, b) => b.count - a.count),
    now,
  }
}

/**
 * The report for a period in a time zone. Each admin tab refetches when the
 * stream says something happened, so identical requests within 2 s share
 * one answer (and one in-flight query); a failed query is never kept.
 */
export function loadActivity(
  range: ActivityRange,
  timeZone: string,
  now = Date.now()
): Promise<ActivityReport> {
  const entries = cache()
  const key = `${range}|${timeZone}`
  const hit = entries.get(key)
  if (hit && now - hit.at < CACHE_MS) return hit.report

  const report = query(range, timeZone, now)
  entries.delete(key)
  entries.set(key, { at: now, report })
  report.catch(() => {
    if (entries.get(key)?.report === report) entries.delete(key)
  })
  // Oldest first in a Map: trim from the front.
  while (entries.size > CACHE_LIMIT) {
    const oldest = entries.keys().next().value
    if (oldest === undefined) break
    entries.delete(oldest)
  }
  return report
}
