/* oxlint-disable eslint/no-await-in-loop -- sequential checks on purpose */
/**
 * Real-API check of `GET /api/spaces/events/lookup`. Run from apps/api:
 *   bun --env-file=../../.env test ./src/calendar/lookup.integration.ts
 * It creates a throwaway space and removes everything it made.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { z } from "zod"

import {
  call,
  cleanupFixtures,
  createFixtures,
  startApi,
  stringAt,
  type Actor,
  type ApiProcess,
  type Fixtures,
} from "../realtime/integration-support"
import { LOOKUP_MAX_IDS } from "./lookup"

let api: ApiProcess
let fx: Fixtures

beforeAll(async () => {
  api = await startApi()
  fx = await createFixtures()
}, 60_000)

afterAll(async () => {
  await api.stop()
  expect(await cleanupFixtures(fx.prefix)).toBe(0)
})

const answer = z.object({
  events: z.array(
    z.object({
      id: z.string(),
      calendarId: z.string(),
      start: z.string(),
      title: z.string(),
      canEdit: z.boolean(),
      series: z
        .object({ isOverride: z.boolean(), occurrence: z.string() })
        .nullable(),
    })
  ),
})

const at = (day: number, hour = 9) =>
  new Date(Date.UTC(2030, 5, day, hour)).toISOString()

function body(calendarId: string, title: string, day: number, extra = {}) {
  return {
    calendarId,
    title,
    allDay: false,
    start: at(day),
    end: at(day, 10),
    ...extra,
  }
}

async function create(calendarId: string, title: string, day: number) {
  const res = await call(api, fx.owner, "POST", "/api/spaces/events", {
    space: fx.s1,
    body: body(calendarId, title, day),
  })
  expect(res.status).toBe(200)
  return stringAt(res.json, "event", "id")
}

async function lookup(actor: Actor, ids: string[]) {
  const query = ids.map((id) => `ids=${encodeURIComponent(id)}`).join("&")
  const res = await call(
    api,
    actor,
    "GET",
    `/api/spaces/events/lookup?${query}`,
    { space: fx.s1 }
  )
  return { status: res.status, events: answer.safeParse(res.json).data?.events }
}

describe("GET /events/lookup", () => {
  test("an event moved to another day and calendar comes back with its new start and calendar (the recents used to drop it)", async () => {
    const id = await create(fx.sharedCalendar, "Moves", 3)
    const moved = await call(api, fx.owner, "PUT", `/api/spaces/events/${id}`, {
      space: fx.s1,
      body: body(fx.privateCalendar, "Moves", 20),
    })
    expect(moved.status).toBe(200)

    const { events } = await lookup(fx.owner, [id])
    expect(events).toHaveLength(1)
    expect(events?.[0]).toMatchObject({
      id,
      calendarId: fx.privateCalendar,
      start: at(20),
      canEdit: true,
    })
  })

  test("an event on a calendar the member cannot see is absent, not an error (private calendars must not leak)", async () => {
    const id = await create(fx.privateCalendar, "Secret", 4)
    const { status, events } = await lookup(fx.member, [id])
    expect(status).toBe(200)
    expect(events).toEqual([])
    expect((await lookup(fx.owner, [id])).events).toHaveLength(1)
  })

  test("a deleted event is absent (a stale cached copy used to keep it listed)", async () => {
    const id = await create(fx.sharedCalendar, "Gone", 5)
    const del = await call(
      api,
      fx.owner,
      "DELETE",
      `/api/spaces/events/${id}`,
      {
        space: fx.s1,
      }
    )
    expect(del.status).toBe(200)
    expect((await lookup(fx.owner, [id])).events).toEqual([])
  })

  test("an event of another space is absent", async () => {
    const res = await call(api, fx.other, "POST", "/api/spaces/events", {
      space: fx.s2,
      body: body(fx.s2Calendar, "Elsewhere", 6),
    })
    const id = stringAt(res.json, "event", "id")
    expect((await lookup(fx.owner, [id])).events).toEqual([])
  })

  test("series occurrences resolve to their current state: moved, untouched, cancelled, series deleted", async () => {
    const made = await call(api, fx.owner, "POST", "/api/spaces/events", {
      space: fx.s1,
      body: body(fx.sharedCalendar, "Daily", 10, {
        recurrence: { freq: "daily", interval: 1, ends: { kind: "never" } },
        timeZone: "UTC",
      }),
    })
    expect(made.status).toBe(200)
    const seriesId = stringAt(made.json, "event", "eventId")
    const key = (day: number) => `${seriesId}~${new Date(at(day)).getTime()}`

    // The 11th moves to the 25th, the 12th is cancelled.
    const moved = await call(
      api,
      fx.owner,
      "PUT",
      `/api/spaces/events/${seriesId}`,
      {
        space: fx.s1,
        body: body(fx.sharedCalendar, "Daily moved", 25, {
          scope: "this",
          occurrence: at(11),
          recurrence: { freq: "daily", interval: 1, ends: { kind: "never" } },
          timeZone: "UTC",
        }),
      }
    )
    expect(moved.status).toBe(200)
    const cancelled = await call(
      api,
      fx.owner,
      "DELETE",
      `/api/spaces/events/${seriesId}?scope=this&occurrence=${encodeURIComponent(at(12))}`,
      { space: fx.s1 }
    )
    expect(cancelled.status).toBe(200)

    const { events } = await lookup(fx.owner, [key(10), key(11), key(12)])
    expect(events?.map((event) => event.id)).toEqual([key(10), key(11)])
    expect(events?.[0]).toMatchObject({
      start: at(10),
      series: { isOverride: false },
    })
    expect(events?.[1]).toMatchObject({
      title: "Daily moved",
      start: at(25),
      series: { isOverride: true, occurrence: at(11) },
    })
    // Not on the rule's own days: never invented.
    expect(
      (
        await lookup(fx.owner, [
          `${seriesId}~${new Date(at(10, 13)).getTime()}`,
        ])
      ).events
    ).toEqual([])

    const del = await call(
      api,
      fx.owner,
      "DELETE",
      `/api/spaces/events/${seriesId}?scope=all`,
      { space: fx.s1 }
    )
    expect(del.status).toBe(200)
    expect((await lookup(fx.owner, [key(10), key(11)])).events).toEqual([])
  })

  test("malformed ids are absent; too many or none are refused", async () => {
    const id = await create(fx.sharedCalendar, "Valid", 7)
    const { status, events } = await lookup(fx.owner, [
      "nope",
      "x~notanumber",
      "~123",
      "br-2030-02-31-x",
      id,
    ])
    expect(status).toBe(200)
    expect(events?.map((event) => event.id)).toEqual([id])

    const many = Array.from({ length: LOOKUP_MAX_IDS + 1 }, (_, i) => `a${i}`)
    expect((await lookup(fx.owner, many)).status).toBe(400)
    expect((await lookup(fx.owner, [])).status).toBe(400)
  })
})
