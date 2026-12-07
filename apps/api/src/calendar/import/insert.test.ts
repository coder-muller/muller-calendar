import { describe, expect, test } from "bun:test"

import {
  buildReport,
  chunk,
  eventsRange,
  fileKeys,
  planImport,
  prepareEvents,
} from "./insert"
import {
  MAXIMUM_LISTED_SKIPS,
  type ImportEvent,
  type ParsedCalendar,
} from "./types"

function event(key: string, patch: Partial<ImportEvent> = {}): ImportEvent {
  return {
    key,
    title: key,
    description: null,
    allDay: false,
    startsAt: new Date("2026-03-01T12:00:00Z"),
    endsAt: new Date("2026-03-01T13:00:00Z"),
    links: [],
    recurrence: null,
    timeZone: null,
    exdates: [],
    overrides: [],
    ...patch,
  }
}

function calendar(events: ImportEvent[], skippedCount = 0): ParsedCalendar {
  return {
    name: "Work",
    timeZone: null,
    events,
    skipped: Array.from({ length: skippedCount }, (_, i) => ({
      title: `s${i}`,
      start: null,
      reason: "invalid_time" as const,
    })),
    cancelled: 2,
    adjustments: {
      titleTruncated: 0,
      descriptionTruncated: 0,
      linksDropped: 0,
      durationExtended: 0,
    },
  }
}

describe("chunk", () => {
  test("splits in order, last part short", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(chunk([], 3)).toEqual([])
  })
})

describe("planImport", () => {
  test("keeps new events, counts the ones already there", () => {
    const parsed = calendar([event("a"), event("b"), event("c")])
    const plan = planImport(parsed, new Set(["b"]))
    expect(plan.fresh.map((e) => e.key)).toEqual(["a", "c"])
    expect(plan.alreadyImported).toBe(1)
  })

  test("a repeated key inside the file is imported once", () => {
    const parsed = calendar([event("a"), event("a")])
    const plan = planImport(parsed, new Set())
    expect(plan.fresh).toHaveLength(1)
    expect(plan.alreadyImported).toBe(1)
    expect(fileKeys(parsed)).toEqual(["a"])
  })
})

describe("prepareEvents", () => {
  test("rejects a bad range and a timed series without a zone", () => {
    const rule: ImportEvent["recurrence"] = {
      freq: "daily",
      interval: 1,
      ends: { kind: "never" },
    }
    const { ready, rejected } = prepareEvents([
      event("ok"),
      event("backwards", { endsAt: new Date("2026-03-01T11:00:00Z") }),
      event("nozone", { recurrence: rule }),
    ])
    expect(ready.map((r) => r.event.key)).toEqual(["ok"])
    expect(rejected.map((r) => [r.title, r.reason])).toEqual([
      ["backwards", "invalid_time"],
      ["nozone", "invalid_time"],
    ])
  })
})

describe("eventsRange", () => {
  test("all-day ends are exclusive midnight, timed use the zone", () => {
    const range = eventsRange(
      [
        event("a", {
          allDay: true,
          startsAt: new Date("2026-03-02T00:00:00Z"),
          endsAt: new Date("2026-03-05T00:00:00Z"),
        }),
        // 01:00 UTC on the 1st is still Feb 28 in São Paulo.
        event("b", {
          startsAt: new Date("2026-03-01T01:00:00Z"),
          endsAt: new Date("2026-03-01T02:00:00Z"),
        }),
      ],
      "America/Sao_Paulo"
    )
    expect(range).toEqual({ first: "2026-02-28", last: "2026-03-04" })
  })

  test("empty file has no range", () => {
    expect(eventsRange([], "UTC")).toBeNull()
  })
})

describe("buildReport", () => {
  test("lists at most MAXIMUM_LISTED_SKIPS but counts all", () => {
    const parsed = calendar([event("a")], MAXIMUM_LISTED_SKIPS + 50)
    const report = buildReport({
      parsed,
      created: 1,
      alreadyImported: 0,
      extraSkipped: [{ title: "x", start: null, reason: "invalid_time" }],
      fallbackTimeZone: "UTC",
      existingCalendars: [],
      calendarId: null,
    })
    expect(report.skipped).toHaveLength(MAXIMUM_LISTED_SKIPS)
    expect(report.skippedCount).toBe(MAXIMUM_LISTED_SKIPS + 51)
    expect(report.total).toBe(1)
    expect(report.cancelled).toBe(2)
  })
})
