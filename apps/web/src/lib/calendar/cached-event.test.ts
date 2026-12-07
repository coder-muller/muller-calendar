import { describe, expect, test } from "bun:test"
import { QueryClient } from "@tanstack/react-query"

import { findCachedEvent } from "@/lib/calendar/cached-event"
import type { CalendarEvent } from "@/lib/calendar/types"
import { queryKeys } from "@/lib/query-keys"

const event = (calendarId: string): CalendarEvent => ({
  id: "e1",
  eventId: "e1",
  calendarId,
  title: "Audiência",
  description: null,
  allDay: false,
  links: [],
  start: new Date("2026-12-08T13:00:00.000Z"),
  end: new Date("2026-12-08T14:00:00.000Z"),
  createdBy: null,
  canEdit: true,
  canDelete: true,
  series: null,
})

describe("findCachedEvent", () => {
  test("an older window invalidated after a move does not win over the refreshed one", () => {
    const client = new QueryClient()
    const stale = queryKeys.eventsRange("s", "a", "b")
    const fresh = queryKeys.eventsRange("s", "c", "d")
    // The stale window is cached first, so a "first window wins" lookup fails.
    client.setQueryData(stale, [event("blue")], { updatedAt: 1000 })
    client.setQueryData(fresh, [event("green")], { updatedAt: 2000 })
    expect(findCachedEvent(client, "s", "e1")?.calendarId).toBe("green")
  })

  test("another space's windows are not read", () => {
    const client = new QueryClient()
    client.setQueryData(queryKeys.eventsRange("other", "a", "b"), [
      event("blue"),
    ])
    expect(findCachedEvent(client, "s", "e1")).toBeUndefined()
  })
})
