import { describe, expect, test } from "bun:test"

import { eventsSnapshot } from "./calendars-routes"
import type { EventRow } from "./series-db"

const row = (id: string) =>
  ({
    id,
    organizationId: "org",
    calendarId: "cal",
    title: id,
    description: null,
    allDay: false,
    links: [],
    startsAt: new Date("2026-01-02T10:00:00Z"),
    endsAt: new Date("2026-01-02T11:00:00Z"),
    createdBy: null,
    recurrence: null,
    timeZone: null,
    exdates: [],
    seriesId: null,
    originalStart: null,
  }) satisfies EventRow

describe("eventsSnapshot", () => {
  test("keeps every event when nothing was cut", () => {
    const snapshot = eventsSnapshot([row("a"), row("b")], 2)
    expect(snapshot.events).toHaveLength(2)
    expect("truncated" in snapshot).toBe(false)
  })

  test("says it was cut, with the real count", () => {
    expect(eventsSnapshot([row("a")], 7000)).toMatchObject({
      truncated: true,
      eventCount: 7000,
    })
  })
})
