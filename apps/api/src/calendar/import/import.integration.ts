/* oxlint-disable eslint/no-await-in-loop -- sequential checks on purpose */
/**
 * Real-database check of the import insert layer (no HTTP). Run from apps/api:
 *   bun --env-file=../../.env test ./src/calendar/import/import.integration.ts
 * It creates a throwaway space and removes everything it made.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { and, eq, inArray } from "drizzle-orm"

import { getDb } from "../../db"
import { calendars, eventActivity, events } from "../../db/schema"
import {
  call,
  cleanupFixtures,
  createFixtures,
  startApi,
  type ApiProcess,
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

async function find(calendarId: string, key: string) {
  const [row] = await getDb()
    .select()
    .from(events)
    .where(and(eq(events.calendarId, calendarId), eq(events.importKey, key)))
  return row
}

const weekly: ImportEvent["recurrence"] = {
  freq: "weekly",
  interval: 1,
  byWeekday: [1],
  ends: { kind: "never" },
}
const series = (key: string): ImportEvent =>
  event(key, {
    startsAt: new Date("2026-03-02T12:00:00Z"),
    endsAt: new Date("2026-03-02T13:00:00Z"),
    recurrence: weekly,
    timeZone: "America/Sao_Paulo",
    overrides: [
      {
        key: `${key}#2026-03-16`,
        originalStart: new Date("2026-03-16T12:00:00Z"),
        title: "moved",
        description: null,
        allDay: false,
        startsAt: new Date("2026-03-16T14:00:00Z"),
        endsAt: new Date("2026-03-16T15:00:00Z"),
        links: [],
      },
    ],
  })
const file = (list: ImportEvent[]): ParsedCalendar => ({
  ...fileOf(),
  events: list,
})

const calA = () => `${fx.prefix}-mv-a`
const calB = () => `${fx.prefix}-mv-b`

async function importInto(calendarId: string, parsed: ParsedCalendar) {
  await getDb().transaction(async (tx) => {
    const { ready } = prepareEvents(planImport(parsed, new Set()).fresh)
    await insertImportedEvents(tx, {
      organizationId: fx.s1,
      calendarId,
      actorId: fx.owner.userId,
      events: ready,
    })
  })
}

describe("moving imported events between calendars", () => {
  let api: ApiProcess
  beforeAll(async () => {
    api = await startApi()
    await getDb()
      .insert(calendars)
      .values(
        [calA(), calB()].map((id) => ({
          id,
          organizationId: fx.s1,
          name: id,
          color: "blue",
          visibility: "space" as const,
          createdBy: fx.owner.userId,
        }))
      )
  }, 40_000)
  afterAll(async () => {
    await api.stop()
  })

  async function move(id: string, to: string, row: typeof events.$inferSelect) {
    return call(api, fx.owner, "PUT", `/api/spaces/events/${id}`, {
      space: fx.s1,
      body: {
        calendarId: to,
        title: row.title,
        allDay: row.allDay,
        start: row.startsAt.toISOString(),
        end: row.endsAt.toISOString(),
        recurrence: row.recurrence,
        timeZone: row.timeZone ?? undefined,
        ...(row.recurrence
          ? { scope: "all", occurrence: row.startsAt.toISOString() }
          : {}),
      },
    })
  }

  test("a move drops the key only when the target already holds it", async () => {
    const both = [
      event("dup@x"),
      event("solo@x"),
      series("dupseries@x"),
      series("soloseries@x"),
    ]
    await importInto(calA(), file(both))
    await importInto(
      calB(),
      file(both.filter((e) => !e.key.startsWith("solo")))
    )

    const db = getDb()
    // Collides: B already holds dup@x.
    const dup = await find(calA(), "dup@x")
    const dupMove = await move(dup?.id ?? "", calB(), dup)
    expect(dupMove.status).toBe(200)
    const [dupAfter] = await db
      .select()
      .from(events)
      .where(eq(events.id, dup.id))
    expect(dupAfter?.calendarId).toBe(calB())
    expect(dupAfter?.importKey).toBeNull()

    // No collision: the key travels with the event.
    const solo = await find(calA(), "solo@x")
    expect((await move(solo.id, calB(), solo)).status).toBe(200)
    const [soloAfter] = await db
      .select()
      .from(events)
      .where(eq(events.id, solo.id))
    expect(soloAfter?.calendarId).toBe(calB())
    expect(soloAfter?.importKey).toBe("solo@x")

    // A whole series with an override, colliding.
    const dupSeries = await find(calA(), "dupseries@x")
    const dupSeriesMove = await move(dupSeries.id, calB(), dupSeries)
    expect(dupSeriesMove.status).toBe(200)
    const dupRows = await db
      .select()
      .from(events)
      .where(eq(events.seriesId, dupSeries.id))
    expect(dupRows).toHaveLength(1)
    expect(dupRows[0]?.calendarId).toBe(calB())
    expect(dupRows[0]?.importKey).toBeNull()
    const [dupMaster] = await db
      .select()
      .from(events)
      .where(eq(events.id, dupSeries.id))
    expect(dupMaster?.calendarId).toBe(calB())
    expect(dupMaster?.importKey).toBeNull()

    // A whole series with an override, not colliding.
    const soloSeries = await find(calA(), "soloseries@x")
    expect((await move(soloSeries.id, calB(), soloSeries)).status).toBe(200)
    const soloRows = await db
      .select()
      .from(events)
      .where(eq(events.seriesId, soloSeries.id))
    expect(soloRows[0]?.calendarId).toBe(calB())
    expect(soloRows[0]?.importKey).toBe("soloseries@x#2026-03-16")
    const [soloMaster] = await db
      .select()
      .from(events)
      .where(eq(events.id, soloSeries.id))
    expect(soloMaster?.importKey).toBe("soloseries@x")
  }, 20_000)
})

describe("import permissions over HTTP", () => {
  let api: ApiProcess
  beforeAll(async () => {
    api = await startApi()
  }, 40_000)
  afterAll(async () => {
    await api.stop()
  })

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    "UID:perm@x",
    "DTSTART:20260301T120000Z",
    "DTEND:20260301T130000Z",
    "SUMMARY:Perm",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n")

  test("a member without calendar permission cannot create a calendar through an import", async () => {
    const name = `${fx.prefix}-denied`
    const response = await call(
      api,
      fx.member,
      "POST",
      "/api/spaces/imports/ics",
      {
        space: fx.s1,
        body: {
          ics,
          fallbackTimeZone: "UTC",
          dryRun: false,
          destination: {
            kind: "new",
            name,
            color: "blue",
            visibility: "space",
          },
        },
      }
    )
    expect(response.status).toBe(403)
    const db = getDb()
    expect(
      await db.select().from(calendars).where(eq(calendars.name, name))
    ).toHaveLength(0)
    expect(
      await db.select().from(events).where(eq(events.importKey, "perm@x"))
    ).toHaveLength(0)
  })

  test("a deleted destination answers 404 and an anonymous call 401", async () => {
    const missing = await call(
      api,
      fx.owner,
      "POST",
      "/api/spaces/imports/ics",
      {
        space: fx.s1,
        body: {
          ics,
          fallbackTimeZone: "UTC",
          dryRun: false,
          destination: { kind: "existing", calendarId: `${fx.prefix}-gone` },
        },
      }
    )
    expect(missing.status).toBe(404)
    const anonymous = await call(
      api,
      { ...fx.owner, cookie: "" },
      "POST",
      "/api/spaces/imports/ics",
      { body: { ics: "x".repeat(1024 * 1024) } }
    )
    expect(anonymous.status).toBe(401)
  })
})
