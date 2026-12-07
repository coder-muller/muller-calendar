import { describe, expect, test } from "bun:test"

import { expandSeries, type RecurrenceRule } from "./recurrence"
import { seriesInputOf } from "./series"
import { collectTop, type TopSource } from "./top-items"

const DAY = 24 * 60 * 60 * 1000
const BASE = Date.parse("2026-03-01T00:00:00Z")

type Item = { start: number; id: string }
const byStart = (a: Item, b: Item) =>
  a.start - b.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const byLatest = (a: Item, b: Item) =>
  b.start - a.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

// Deterministic pseudo random numbers.
function random(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

type Series = {
  id: string
  start: number
  rule: RecurrenceRule
  endsAt: number | null
}

function occurrencesOf(
  series: Series,
  from: number,
  to: number,
  limit: number
): Item[] {
  return expandSeries(
    seriesInputOf({
      allDay: false,
      startsAt: new Date(series.start),
      endsAt: new Date(series.start + 3600_000),
      timeZone: "UTC",
      recurrence: series.rule,
    }),
    { from: new Date(from), to: new Date(to) },
    { limit }
  ).map((occurrence) => ({
    start: occurrence.start.getTime(),
    id: `${series.id}:${occurrence.start.getTime()}`,
  }))
}

const rule = (freq: "daily" | "weekly", interval = 1): RecurrenceRule => ({
  freq,
  interval,
  ends: { kind: "never" },
})

describe("collectTop (earliest events)", () => {
  test("matches sorting everything, for dense series ordered by master start", () => {
    const next = random(7)
    const windowFrom = BASE + 100 * DAY
    const windowTo = windowFrom + 61 * DAY
    const limit = 2000
    const series: Series[] = Array.from({ length: 100 }, (_, i) => ({
      id: `s${String(i).padStart(3, "0")}`,
      // Some start long before the window, some inside it.
      start:
        BASE +
        Math.floor(next() * 150) * DAY +
        Math.floor(next() * 24) * 3600_000,
      rule: rule("daily"),
      endsAt: null,
    })).toSorted((a, b) => a.start - b.start)
    const singles: Item[] = Array.from({ length: 300 }, (_, i) => ({
      start: windowFrom + Math.floor(next() * 61 * DAY),
      id: `single${i}`,
    }))

    const earliestStart = windowFrom - 367 * DAY
    const sources: TopSource<Item>[] = series.map((s) => ({
      bound: Math.max(s.start, earliestStart),
      expand: () => occurrencesOf(s, windowFrom, windowTo, limit),
    }))
    const naive = [
      ...singles,
      ...series.flatMap((s) => occurrencesOf(s, windowFrom, windowTo, limit)),
    ]
      .toSorted(byStart)
      .slice(0, limit)

    let expanded = 0
    const counted: TopSource<Item>[] = sources.map((source) => ({
      bound: source.bound,
      expand: (cutoff: number | null) => {
        expanded++
        return source.expand(cutoff)
      },
    }))
    const result = collectTop(singles, counted, {
      limit,
      compare: byStart,
      startOf: (item) => item.start,
      beyond: (bound, cutoff) => bound > cutoff,
    })
    expect(result).toEqual(naive)
    // The old budgeted loop dropped hundreds of the true first items.
    expect(result.length).toBe(limit)
    expect(expanded).toBeLessThanOrEqual(series.length)
  })

  test("random scenarios equal the naive result and stop early when possible", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const next = random(seed)
      const windowFrom = BASE + 40 * DAY
      const windowTo = windowFrom + (5 + Math.floor(next() * 40)) * DAY
      const limit = 20 + Math.floor(next() * 200)
      const series: Series[] = Array.from(
        { length: 5 + Math.floor(next() * 40) },
        (_, i) => ({
          id: `s${String(i).padStart(3, "0")}`,
          start:
            BASE +
            Math.floor(next() * 90) * DAY +
            Math.floor(next() * 24) * 3600_000,
          rule:
            next() < 0.7
              ? rule("daily", 1 + Math.floor(next() * 2))
              : rule("weekly"),
          endsAt: null,
        })
      ).toSorted((a, b) => a.start - b.start)
      const singles: Item[] = Array.from(
        { length: Math.floor(next() * 300) },
        (_, i) => ({
          start: windowFrom + Math.floor(next() * (windowTo - windowFrom)),
          id: `single${i}`,
        })
      )
      const naive = [
        ...singles,
        ...series.flatMap((s) => occurrencesOf(s, windowFrom, windowTo, limit)),
      ]
        .toSorted(byStart)
        .slice(0, limit)
      const result = collectTop(
        singles,
        series.map((s) => ({
          bound: Math.max(s.start, windowFrom - 367 * DAY),
          expand: () => occurrencesOf(s, windowFrom, windowTo, limit),
        })),
        {
          limit,
          compare: byStart,
          startOf: (item) => item.start,
          beyond: (bound, cutoff) => bound > cutoff,
        }
      )
      expect(result).toEqual(naive)
    }
  })
})

describe("collectTop (latest past results)", () => {
  test("random scenarios equal the naive result with latest-ending series first", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const next = random(seed * 31)
      const now = BASE + 300 * DAY
      const horizonFrom = now - 730 * DAY
      const limit = 1 + Math.floor(next() * 30)
      const series: Series[] = Array.from(
        { length: 3 + Math.floor(next() * 30) },
        (_, i) => {
          const start = BASE + Math.floor(next() * 280) * DAY
          const ended = next() < 0.4
          return {
            id: `s${String(i).padStart(3, "0")}`,
            start,
            rule: next() < 0.6 ? rule("daily") : rule("weekly", 2),
            endsAt: ended ? start + Math.floor(next() * 120) * DAY : null,
          }
        }
      )
      const within = (s: Series) => {
        const items = occurrencesOf(
          s,
          Math.max(s.start, horizonFrom),
          now,
          732
        ).filter(
          (item) =>
            item.start + 3600_000 <= now &&
            (s.endsAt === null || item.start < s.endsAt)
        )
        return items
      }
      const past: Item[] = Array.from({ length: 5 }, (_, i) => ({
        start: now - Math.floor(next() * 200) * DAY,
        id: `single${i}`,
      }))
      const naive = [...past, ...series.flatMap(within)]
        .toSorted(byLatest)
        .slice(0, limit)
      const result = collectTop(
        past,
        series
          .map((s) => ({
            bound: Math.min(now, s.endsAt ?? Number.POSITIVE_INFINITY),
            s,
          }))
          .toSorted((a, b) => b.bound - a.bound)
          .map(({ bound, s }) => ({
            bound,
            expand: (cutoff: number | null) =>
              occurrencesOf(
                s,
                Math.max(s.start, horizonFrom, cutoff ?? horizonFrom),
                now,
                732
              ).filter(
                (item) =>
                  item.start + 3600_000 <= now &&
                  (s.endsAt === null || item.start < s.endsAt)
              ),
          })),
        {
          limit,
          compare: byLatest,
          startOf: (item) => item.start,
          beyond: (bound, cutoff) => bound < cutoff,
        }
      )
      expect(result).toEqual(naive)
    }
  })

  test("a zero limit collects nothing", () => {
    expect(
      collectTop([{ start: 1, id: "a" }], [], {
        limit: 0,
        compare: byStart,
        startOf: (item) => item.start,
        beyond: () => true,
      })
    ).toEqual([])
  })
})
