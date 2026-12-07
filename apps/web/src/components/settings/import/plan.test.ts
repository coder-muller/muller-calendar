import { describe, expect, test } from "bun:test"

import { demoReport } from "@/components/settings/import/demo/demo-data"
import { morphDuration } from "@/components/settings/import/import-motion"
import {
  BASE_CHECK,
  clampName,
  defaultDestination,
  findCreatedCalendar,
  isImportable,
  outcomeOf,
  planOf,
  totalsOf,
} from "@/components/settings/import/plan"
import type { ImportRow } from "@/components/settings/import/types"
import {
  checkErrorMessage,
  importErrorMessage,
  isPermanentFailure,
} from "@/components/settings/import/failures"
import {
  flowReducer,
  initialFlowState,
} from "@/components/settings/import/flow-state"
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

  test("a space switched elsewhere and a timeout are retryable, with a message", () => {
    const changed = new ApiError("SPACE_CHANGED", "", 409)
    expect(isPermanentFailure(changed)).toBe(false)
    expect(importErrorMessage(changed, "x")).toContain("trocou de espaço")
    const timeout = new ApiError("TIMEOUT", "", 0)
    expect(isPermanentFailure(timeout)).toBe(false)
    expect(importErrorMessage(timeout, "x")).toContain("demorou")
  })

  test("a failed check says whether the file or the server is to blame", () => {
    expect(checkErrorMessage(new ApiError("INVALID_ICS", "", 400))).toContain(
      "não parece um calendário"
    )
    expect(checkErrorMessage(new ApiError("NETWORK", "", 0))).toContain(
      "conectar"
    )
    expect(checkErrorMessage(new ApiError("X", "", 500))).toContain("servidor")
    expect(checkErrorMessage(new ApiError("X", "", 422))).toContain("ler")
  })
})

describe("clampName", () => {
  test("never splits an emoji at the limit", () => {
    const name = `${"a".repeat(59)}😀 extra`
    expect(clampName(name)).toBe("a".repeat(59))
    expect(clampName(`${"a".repeat(58)}😀`)).toBe(`${"a".repeat(58)}😀`)
    expect(clampName("  Pessoal ")).toBe("Pessoal")
  })
})

describe("findCreatedCalendar", () => {
  const calendars = [
    { id: "old", name: "Trabalho" },
    { id: "mine", name: " Trabalho " },
    { id: "other", name: "Outro" },
    { id: "ro", name: "Trabalho" },
  ]
  const base = {
    calendars,
    before: new Set(["old"]),
    taken: new Set<string>(),
    writable: new Set(["old", "mine", "other"]),
    name: "trabalho",
  }

  test("reuses a new, free, writable calendar with the row's name", () => {
    expect(findCreatedCalendar(base)).toBe("mine")
  })

  test("not one that another row of the batch already uses", () => {
    expect(
      findCreatedCalendar({ ...base, taken: new Set(["mine"]) })
    ).toBeNull()
  })

  test("not one that existed before, is read-only or is named otherwise", () => {
    expect(
      findCreatedCalendar({ ...base, before: new Set(["old", "mine"]) })
    ).toBeNull()
    expect(
      findCreatedCalendar({ ...base, writable: new Set(["old"]) })
    ).toBeNull()
    expect(findCreatedCalendar({ ...base, name: "Pessoal" })).toBeNull()
  })
})

describe("what became of each row", () => {
  test("unreadable, skipped and nothing-new rows are told apart", () => {
    expect(
      outcomeOf(
        row({
          ics: null,
          checks: { [BASE_CHECK]: { state: "failed", message: "Ruim." } },
        })
      )
    ).toEqual({ kind: "unreadable", message: "Ruim." })
    expect(outcomeOf(row({ destination: { kind: "skip" } })).kind).toBe(
      "skipped"
    )
    expect(
      outcomeOf(
        row({
          checks: {
            [BASE_CHECK]: {
              state: "ready",
              report: demoReport({ events: 5, created: 0, alreadyImported: 5 }),
            },
            "existing:c1": {
              state: "ready",
              report: demoReport({ events: 5, created: 0, alreadyImported: 5 }),
            },
          },
        })
      ).kind
    ).toBe("nothing-new")
  })

  test("rows that cannot be imported are counted for the review", () => {
    const bad = row({
      id: "b",
      ics: null,
      checks: { [BASE_CHECK]: { state: "failed", message: "x" } },
    })
    expect(totalsOf([row(), bad]).excluded).toBe(1)
    expect(totalsOf([row({ destination: { kind: "skip" } })]).excluded).toBe(0)
  })

  test("starting the import keeps every row for the summary", () => {
    const skipped = row({ id: "s", destination: { kind: "skip" } })
    const bad = row({
      id: "b",
      ics: null,
      checks: { [BASE_CHECK]: { state: "failed", message: "x" } },
    })
    const go = row({ id: "g" })
    const state = flowReducer(
      { ...initialFlowState, stage: "review", rows: [skipped, bad, go] },
      { type: "import-started", ids: ["g"] }
    )
    expect(state.rows.map((entry) => entry.id)).toEqual(["s", "b", "g"])
    expect(state.rows[2]?.run.state).toBe("queued")
    expect(state.rows[0]?.run.state).toBe("idle")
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
