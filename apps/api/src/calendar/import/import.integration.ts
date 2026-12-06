/* oxlint-disable eslint/no-await-in-loop -- sequential checks on purpose */
/**
 * Real-database check of the import insert layer (no HTTP). Run from apps/api:
 *   bun --env-file=../../.env test ./src/calendar/import/import.integration.ts
 * It creates a throwaway space and removes everything it made.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { and, eq, inArray } from "drizzle-orm"

import { getDb } from "../../db"
import { eventActivity, events } from "../../db/schema"
import {
  cleanupFixtures,
  createFixtures,
  type Fixtures,
} from "../../realtime/integration-support"
import type { Viewer } from "../access"
import {
  buildReport,
  fileKeys,
  findExistingCalendars,
  findImportedKeys,
  insertImportedEvents,
  planImport,
  prepareEvents,
} from "./insert"
import type { ImportEvent, ParsedCalendar } from "./types"

let fx: Fixtures
beforeAll(async () => {
  fx = await createFixtures()
})
afterAll(async () => {
  expect(await cleanupFixtures(fx.prefix)).toBe(0)
})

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

function fileOf(): ParsedCalendar {
  const weekly: ImportEvent["recurrence"] = {
    freq: "weekly",
    interval: 1,
    byWeekday: [1],
    ends: { kind: "never" },
  }
  const many = Array.from({ length: 1200 }, (_, i) =>
    event(`single-${i}@x`, {
      startsAt: new Date(Date.UTC(2026, 0, 1 + (i % 28), 9)),
      endsAt: new Date(Date.UTC(2026, 0, 1 + (i % 28), 10)),
    })
  )
  return {
    name: "Work",
    timeZone: null,
    cancelled: 0,
    skipped: [],
    adjustments: {
      titleTruncated: 0,
      descriptionTruncated: 0,
      linksDropped: 0,
      durationExtended: 0,
    },
    events: [
      ...many,
      event("allday@x", {
        allDay: true,
        startsAt: new Date("2026-05-01T00:00:00Z"),
        endsAt: new Date("2026-05-03T00:00:00Z"),
      }),
      event("series@x", {
        startsAt: new Date("2026-03-02T12:00:00Z"),
        endsAt: new Date("2026-03-02T13:00:00Z"),
        recurrence: weekly,
        timeZone: "America/Sao_Paulo",
        exdates: [new Date("2026-03-09T12:00:00Z")],
        overrides: [
          {
            key: "series@x#2026-03-16",
            originalStart: new Date("2026-03-16T12:00:00Z"),
            title: "moved",
            description: null,
            allDay: false,
            startsAt: new Date("2026-03-16T14:00:00Z"),
            endsAt: new Date("2026-03-16T15:00:00Z"),
            links: [],
          },
        ],
      }),
      event("bad@x", { endsAt: new Date("2026-03-01T11:00:00Z") }),
    ],
  }
}

async function runImport(parsed: ParsedCalendar) {
  const db = getDb()
  const keys = fileKeys(parsed)
  return db.transaction(async (tx) => {
    const present = await findImportedKeys(tx, fx.sharedCalendar, keys)
    const plan = planImport(parsed, present)
    const { ready, rejected } = prepareEvents(plan.fresh)
    const { created } = await insertImportedEvents(tx, {
      organizationId: fx.s1,
      calendarId: fx.sharedCalendar,
      actorId: fx.owner.userId,
      events: ready,
    })
    return { created, already: plan.alreadyImported, rejected }
  })
}

describe("import insert layer", () => {
  const parsed = fileOf()

  test("creates singles, all-day, series with exdates and overrides", async () => {
    const started = performance.now()
    const first = await runImport(parsed)
    const elapsed = performance.now() - started
    expect(first.created).toBe(1202)
    expect(first.already).toBe(0)
    expect(first.rejected.map((r) => r.title)).toEqual(["bad@x"])
    expect(elapsed).toBeLessThan(5000)

    const db = getDb()
    const [master] = await db
      .select()
      .from(events)
      .where(
        and(
          eq(events.calendarId, fx.sharedCalendar),
          eq(events.importKey, "series@x")
        )
      )
    expect(master?.recurrence?.freq).toBe("weekly")
    expect(master?.timeZone).toBe("America/Sao_Paulo")
    expect(master?.exdates.map((d) => d.toISOString())).toEqual([
      "2026-03-09T12:00:00.000Z",
    ])
    expect(master?.recurrenceEndsAt).toBeNull()
    expect(master?.createdBy).toBe(fx.owner.userId)

    const overrides = await db
      .select()
      .from(events)
      .where(eq(events.seriesId, master?.id ?? ""))
    expect(overrides).toHaveLength(1)
    expect(overrides[0]?.importKey).toBe("series@x#2026-03-16")
    expect(overrides[0]?.recurrence).toBeNull()

    const [allDay] = await db
      .select()
      .from(events)
      .where(eq(events.importKey, "allday@x"))
    expect(allDay?.allDay).toBe(true)

    const created = await db
      .select({ id: events.id })
      .from(events)
      .where(
        and(
          eq(events.calendarId, fx.sharedCalendar),
          inArray(events.importKey, fileKeys(parsed))
        )
      )
    const history = await db
      .select({ action: eventActivity.action })
      .from(eventActivity)
      .where(
        inArray(
          eventActivity.eventId,
          created.map((row) => row.id)
        )
      )
    expect(history).toHaveLength(1202)
    expect(history.every((row) => row.action === "created")).toBe(true)
  })

  test("running it again creates nothing", async () => {
    const second = await runImport(parsed)
    expect(second.created).toBe(0)
    expect(second.already).toBe(1202)
  })

  test("the calendar is listed as already holding the file", async () => {
    const viewer: Viewer = {
      userId: fx.owner.userId,
      permissions: {},
      access: { full: true },
    }
    const found = await findExistingCalendars(
      getDb(),
      fx.s1,
      viewer,
      fileKeys(parsed)
    )
    expect(found).toEqual([{ calendarId: fx.sharedCalendar, count: 1202 }])
    const report = buildReport({
      parsed,
      created: 0,
      alreadyImported: 1202,
      extraSkipped: [],
      fallbackTimeZone: "UTC",
      existingCalendars: found,
      calendarId: null,
    })
    expect(report.range?.first).toBe("2026-01-01")
  })
})
