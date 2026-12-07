import { describe, expect, test } from "bun:test"

import { demoReport } from "@/components/settings/import/demo/demo-data"
import { morphDuration } from "@/components/settings/import/import-motion"
import {
  BASE_CHECK,
  defaultDestination,
  isImportable,
  planOf,
  totalsOf,
} from "@/components/settings/import/plan"
import type { ImportRow } from "@/components/settings/import/types"
import { isPermanentFailure } from "@/components/settings/import/use-import-flow"
import { ApiError } from "@/lib/api"

function row(overrides: Partial<ImportRow> = {}): ImportRow {
  return {
    id: "a",
    fallbackName: "a",
    ics: "x",
    color: "blue",
    newName: "A",
    destination: { kind: "existing", calendarId: "c1" },
    checks: {
      [BASE_CHECK]: { state: "ready", report: demoReport({ events: 10 }) },
    },
    run: { state: "idle" },
    notice: null,
    ...overrides,
  }
}

describe("a destination being measured", () => {
  test("keeps the plain numbers on show, marked stale, and cannot go yet", () => {
    const pending = row({
      checks: {
        [BASE_CHECK]: { state: "ready", report: demoReport({ events: 10 }) },
        "existing:c1": { state: "pending" },
      },
    })
    const plan = planOf(pending)
    expect(plan.state === "ready" && plan.stale && plan.create).toBe(10)
    expect(isImportable(pending)).toBe(false)
    expect(totalsOf([pending])).toMatchObject({ create: 10, checking: true })
  })
})

describe("rows already imported", () => {
  test("never go twice and leave the totals", () => {
    const done = row({
      destination: { kind: "new", visibility: "private" },
      run: { state: "done", report: demoReport({ events: 10 }) },
    })
    expect(isImportable(done)).toBe(false)
    expect(totalsOf([done]).create).toBe(0)
  })
})

describe("failures a retry cannot fix", () => {
  test("limits and refusals send the person back; network and 5xx retry", () => {
    expect(
      isPermanentFailure(new ApiError("PRIVATE_CALENDAR_LIMIT", "x", 409))
    ).toBe(true)
    expect(isPermanentFailure(new ApiError("FORBIDDEN", "x", 403))).toBe(true)
    expect(isPermanentFailure(new ApiError("X", "x", 500))).toBe(false)
    expect(isPermanentFailure(new ApiError("X", "x", 401))).toBe(false)
    expect(isPermanentFailure(new TypeError("Failed to fetch"))).toBe(false)
  })
})

describe("the card's height tween", () => {
  test("skips tiny changes and scales with the distance, within 150-250ms", () => {
    expect(morphDuration(4)).toBe(0)
    expect(morphDuration(100)).toBe(0.2)
    expect(morphDuration(60)).toBe(0.15)
    expect(morphDuration(-2000)).toBe(0.25)
  })
})

const reportWith = (counts: Array<[string, number]>) => ({
  ...demoReport({ events: 10 }),
  existingCalendars: counts.map(([calendarId, count]) => ({
    calendarId,
    count,
  })),
})

describe("the default destination", () => {
  const writable = [
    { id: "work", name: "Trabalho" },
    { id: "home", name: "Pessoal" },
  ]
  test("is the calendar holding most of the file's events", () => {
    expect(
      defaultDestination(
        reportWith([
          ["work", 9],
          ["home", 2],
        ]),
        writable,
        "Pessoal"
      )
    ).toEqual({ kind: "existing", calendarId: "work" })
  })

  test("prefers the same name on a tie", () => {
    expect(
      defaultDestination(
        reportWith([
          ["work", 5],
          ["home", 5],
        ]),
        writable,
        " pessoal "
      )
    ).toEqual({ kind: "existing", calendarId: "home" })
  })

  test("ignores calendars the person cannot write to", () => {
    expect(
      defaultDestination(reportWith([["other", 9]]), writable, "Pessoal")
    ).toEqual({ kind: "new", visibility: "private" })
  })
})
