import { describe, expect, test } from "bun:test"

import type { RecurrenceRule } from "./recurrence"
import {
  changedContent,
  movedStart,
  occurrenceKey,
  planScope,
  remainingRule,
  resolveSeriesColumns,
  sameSchedule,
  seriesDto,
  seriesInputOf,
  splitExdates,
  truncatedRule,
  withExdate,
  withoutExdate,
} from "./series"

const daily = (ends: RecurrenceRule["ends"]): RecurrenceRule => ({
  freq: "daily",
  interval: 1,
  ends,
})
const at = (iso: string) => new Date(iso)
const lasting = (ms: number) => ({
  allDay: false,
  startsAt: at("2026-03-02T12:00:00Z"),
  endsAt: new Date(at("2026-03-02T12:00:00Z").getTime() + ms),
})
const master = {
  id: "s1",
  allDay: false,
  startsAt: at("2026-03-02T12:00:00Z"),
  endsAt: at("2026-03-02T13:00:00Z"),
  timeZone: "UTC",
}

describe("planScope", () => {
  test("following on the first occurrence is the whole series", () => {
    expect(planScope("following", true)).toBe("all")
    expect(planScope("following", false)).toBe("split")
    expect(planScope("this", true)).toBe("this")
    expect(planScope("all", false)).toBe("all")
  })
})

const series = (rule: RecurrenceRule) =>
  seriesInputOf({ ...master, recurrence: rule })

describe("truncatedRule and remainingRule", () => {
  test("count rules split their count", () => {
    const input = series(daily({ kind: "count", count: 10 }))
    const occurrence = at("2026-03-07T12:00:00Z")
    expect(truncatedRule(input, occurrence).ends).toEqual({
      kind: "count",
      count: 5,
    })
    expect(remainingRule(input, occurrence).ends).toEqual({
      kind: "count",
      count: 5,
    })
  })

  test("other rules end the day before and continue unchanged", () => {
    const input = series(daily({ kind: "never" }))
    const occurrence = at("2026-03-07T12:00:00Z")
    expect(truncatedRule(input, occurrence).ends).toEqual({
      kind: "until",
      date: "2026-03-06",
    })
    expect(remainingRule(input, occurrence)).toEqual(input.rule)
  })
})

describe("movedStart", () => {
  test("moves the master by the same distance as the occurrence", () => {
    const moved = movedStart({
      master,
      occurrence: at("2026-03-05T12:00:00Z"),
      next: {
        allDay: false,
        timeZone: "UTC",
        startsAt: at("2026-03-05T14:00:00Z"),
        endsAt: at("2026-03-05T16:00:00Z"),
      },
    })
    expect(moved?.startsAt.toISOString()).toBe("2026-03-02T14:00:00.000Z")
    expect(moved?.endsAt.toISOString()).toBe("2026-03-02T16:00:00.000Z")
  })

  test("keeps the wall clock across a DST change", () => {
    // 09:00 in New York before and after the 2026-03-08 change.
    const nyMaster = {
      ...master,
      timeZone: "America/New_York",
      startsAt: at("2026-03-02T14:00:00Z"),
      endsAt: at("2026-03-02T15:00:00Z"),
    }
    const moved = movedStart({
      master: nyMaster,
      occurrence: at("2026-03-10T13:00:00Z"),
      next: {
        allDay: false,
        timeZone: "America/New_York",
        startsAt: at("2026-03-10T14:00:00Z"), // 10:00 local
        endsAt: at("2026-03-10T15:00:00Z"),
      },
    })
    expect(moved?.startsAt.toISOString()).toBe("2026-03-02T15:00:00.000Z")
  })

  test("is null outside the supported years", () => {
    expect(
      movedStart({
        master: {
          ...master,
          allDay: true,
          timeZone: null,
          startsAt: at("0001-01-02T00:00:00Z"),
          endsAt: at("0001-01-03T00:00:00Z"),
        },
        occurrence: at("0001-01-10T00:00:00Z"),
        next: {
          allDay: true,
          timeZone: null,
          startsAt: at("0001-01-02T00:00:00Z"),
          endsAt: at("0001-01-03T00:00:00Z"),
        },
      })
    ).toBeNull()
  })
})

describe("sameSchedule", () => {
  const base = { ...master, rule: daily({ kind: "never" }) }
  test("ignores rule key order and compares times", () => {
    expect(sameSchedule(base, { ...base })).toBe(true)
    expect(
      sameSchedule(base, { ...base, endsAt: at("2026-03-02T14:00:00Z") })
    ).toBe(false)
    expect(
      sameSchedule(base, { ...base, rule: daily({ kind: "count", count: 3 }) })
    ).toBe(false)
  })
})

describe("changedContent", () => {
  const before = {
    calendarId: "a",
    title: "t",
    description: null,
    links: ["https://x.test"],
  }
  test("lists only what differs", () => {
    expect(changedContent(before, { ...before })).toEqual({})
    expect(
      changedContent(before, { ...before, title: "u", links: [] })
    ).toEqual({ title: "u", links: [] })
  })
})

describe("exdates", () => {
  const a = at("2026-03-02T12:00:00Z")
  const b = at("2026-03-05T12:00:00Z")
  test("add, remove and split by instant", () => {
    expect(withExdate([a], a)).toHaveLength(1)
    expect(withExdate([a], b)).toHaveLength(2)
    expect(withoutExdate([a, b], a)).toEqual([b])
    expect(splitExdates([a, b], b)).toEqual({ before: [a], after: [b] })
  })
})

describe("wire helpers", () => {
  test("occurrence key and dto", () => {
    expect(occurrenceKey("s1", master.startsAt)).toBe(
      `s1~${master.startsAt.getTime()}`
    )
    const dto = seriesDto(
      { ...master, recurrence: daily({ kind: "never" }) },
      at("2026-03-03T12:00:00Z"),
      true
    )
    expect(dto).toMatchObject({
      id: "s1",
      occurrence: "2026-03-03T12:00:00.000Z",
      isFirst: false,
      isOverride: true,
    })
  })

  test("series columns: zone only for timed series", () => {
    const timed = master
    const rule = daily({ kind: "count", count: 3 })
    expect(resolveSeriesColumns(timed, rule, undefined)).toEqual({
      ok: false,
      reason: "INVALID_TIME_ZONE",
    })
    expect(resolveSeriesColumns(timed, rule, "Nope/Zone").ok).toBe(false)
    const ok = resolveSeriesColumns(timed, rule, "UTC")
    expect(ok).toMatchObject({ ok: true, timeZone: "UTC" })
    expect(ok.ok && ok.recurrenceEndsAt?.toISOString()).toBe(
      "2026-03-04T13:00:00.000Z"
    )
    expect(
      resolveSeriesColumns({ ...timed, allDay: true }, rule, "UTC")
    ).toMatchObject({ ok: true, timeZone: null })
    expect(resolveSeriesColumns(timed, null, "UTC")).toEqual({
      ok: true,
      recurrence: null,
      timeZone: null,
      recurrenceEndsAt: null,
    })
  })

  test("series columns: an occurrence may not outlast the repeat", () => {
    const day = 24 * 60 * 60 * 1000
    const rule = daily({ kind: "never" })
    expect(resolveSeriesColumns(lasting(day), rule, "UTC").ok).toBe(true)
    expect(resolveSeriesColumns(lasting(day + 1), rule, "UTC")).toEqual({
      ok: false,
      reason: "DURATION_TOO_LONG",
    })
    // Not a series: any duration is fine.
    expect(resolveSeriesColumns(lasting(300 * day), null, "UTC").ok).toBe(true)
    // The check comes before the zone one.
    expect(resolveSeriesColumns(lasting(2 * day), rule, undefined)).toEqual({
      ok: false,
      reason: "DURATION_TOO_LONG",
    })
  })

  test("series columns: a legacy series keeps being editable as it is", () => {
    const day = 24 * 60 * 60 * 1000
    const rule = daily({ kind: "never" })
    const legacy = { rule, durationMs: 3 * day }
    // Same rule and duration as stored: allowed.
    expect(resolveSeriesColumns(lasting(3 * day), rule, "UTC", legacy).ok).toBe(
      true
    )
    // Same rule written again, not the same object.
    expect(
      resolveSeriesColumns(
        lasting(3 * day),
        daily({ kind: "never" }),
        "UTC",
        legacy
      ).ok
    ).toBe(true)
    // A new duration or a new rule is checked again.
    expect(resolveSeriesColumns(lasting(4 * day), rule, "UTC", legacy)).toEqual(
      { ok: false, reason: "DURATION_TOO_LONG" }
    )
    expect(
      resolveSeriesColumns(
        lasting(3 * day),
        { ...rule, interval: 2 },
        "UTC",
        legacy
      )
    ).toEqual({ ok: false, reason: "DURATION_TOO_LONG" })
    // Other rules still apply, and a create (no previous) always checks.
    expect(
      resolveSeriesColumns(lasting(3 * day), rule, undefined, legacy)
    ).toEqual({ ok: false, reason: "INVALID_TIME_ZONE" })
    expect(resolveSeriesColumns(lasting(3 * day), rule, "UTC", null)).toEqual({
      ok: false,
      reason: "DURATION_TOO_LONG",
    })
  })
})
