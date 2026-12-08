import { describe, expect, test } from "bun:test"
import { QueryClient } from "@tanstack/react-query"

import { findCachedEvent } from "@/lib/calendar/cached-event"
import {
  planEdit,
  rememberPreview,
  restoreChanged,
  restoreFromPreview,
} from "@/lib/calendar/event-undo"
import type { CalendarEvent } from "@/lib/calendar/types"
import { queryKeys } from "@/lib/query-keys"

const at = (hour: number): CalendarEvent => ({
  id: "e1",
  eventId: "e1",
  calendarId: "c1",
  title: "Audiência",
  description: null,
  allDay: false,
  links: [],
  start: new Date(Date.UTC(2026, 11, 8, hour)),
  end: new Date(Date.UTC(2026, 11, 8, hour + 1)),
  createdBy: null,
  canEdit: true,
  canDelete: true,
  series: null,
})

const stale = queryKeys.eventsRange("s", "a", "b")
const fresh = queryKeys.eventsRange("s", "c", "d")

describe("optimistic edit across windows with different copies", () => {
  test("the edit's base is the newest copy, not the first (stale) window's", () => {
    const client = new QueryClient()
    // Cached first but invalidated and never refetched: still 10:00.
    client.setQueryData(stale, [at(10)], { updatedAt: 1000 })
    client.setQueryData(fresh, [at(11)], { updatedAt: 2000 })
    expect(findCachedEvent(client, "s", "e1")?.start).toEqual(at(11).start)
  })

  test("rollback gives each window back its own copy, not one copy everywhere", () => {
    const { writes, undo } = planEdit(
      [
        [stale, [at(10)]],
        [fresh, [at(11)]],
      ],
      (event) => ({ ...event, ...at(12) })
    )
    const rolled = undo.changed.map(({ key, previous }) =>
      restoreChanged(
        writes.find((write) => write.key === key)?.events,
        previous
      )
    )
    expect(rolled[0]?.[0]?.start).toEqual(at(10).start)
    expect(rolled[1]?.[0]?.start).toEqual(at(11).start)
  })

  test("a dragged preview rolls back to each window's pre-preview copy", () => {
    const original = at(11)
    rememberPreview(original, [
      { key: stale, previous: at(10) },
      { key: fresh, previous: at(11) },
    ])
    // Both windows now hold the previewed 12:00 position.
    const { undo } = planEdit(
      [
        [stale, [at(12)]],
        [fresh, [at(12)]],
      ],
      (event) => ({ ...event, ...at(13) }),
      restoreFromPreview(original)
    )
    expect(undo.changed.map((change) => change.previous.start)).toEqual([
      at(10).start,
      at(11).start,
    ])
  })

  test("without a recorded preview the given original is restored", () => {
    const { undo } = planEdit(
      [[fresh, [at(12)]]],
      (event) => ({ ...event, ...at(13) }),
      restoreFromPreview(at(11))
    )
    expect(undo.changed[0]?.previous.start).toEqual(at(11).start)
  })
})
