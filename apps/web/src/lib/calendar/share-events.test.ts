import { describe, expect, test } from "bun:test"
import { QueryClient } from "@tanstack/react-query"

import { shareEvents } from "@/lib/calendar/share-events"
import {
  parseEvent,
  type CalendarEvent,
  type WireEvent,
} from "@/lib/calendar/types"

const WIRE: WireEvent = {
  id: "series~1",
  eventId: "series",
  calendarId: "cal",
  title: "Aula",
  description: null,
  allDay: false,
  links: ["https://a.test"],
  start: "2026-12-02T13:00:00.000Z",
  end: "2026-12-02T14:00:00.000Z",
  createdBy: { id: "u", name: "Ana" },
  canEdit: true,
  canDelete: true,
  series: {
    id: "series",
    rule: {
      freq: "weekly",
      interval: 1,
      byWeekday: [3],
      ends: { kind: "never" },
    },
    timeZone: null,
    occurrence: "2026-12-02T13:00:00.000Z",
    isFirst: true,
    isOverride: false,
  },
}
const OTHER: WireEvent = { ...WIRE, id: "e2", eventId: "e2", series: null }

function shareList(old: unknown, next: unknown): CalendarEvent[] {
  const shared = shareEvents(old, next)
  if (!Array.isArray(shared)) throw new Error("not a list")
  // Same array, so `toBe` still checks identity.
  return shared satisfies unknown[] as CalendarEvent[]
}

const parse = (...wire: WireEvent[]) => wire.map((event) => parseEvent(event))

describe("shareEvents", () => {
  test("returns the previous array when nothing changed", () => {
    const old = parse(WIRE, OTHER)
    expect(shareList(old, parse(WIRE, OTHER))).toBe(old)
  })

  test("keeps unchanged events and replaces only the changed one", () => {
    const old = parse(WIRE, OTHER)
    const next = shareList(old, parse(WIRE, { ...OTHER, title: "Outra" }))
    expect(next).not.toBe(old)
    expect(next[0]).toBe(old[0])
    expect(next[1]).not.toBe(old[1])
    expect(next[1]!.title).toBe("Outra")
  })

  test("detects changes in times, links, rule and occurrence", () => {
    const old = parse(WIRE)
    const changes: WireEvent[] = [
      { ...WIRE, end: "2026-12-02T15:00:00.000Z" },
      { ...WIRE, links: [] },
      { ...WIRE, canEdit: false },
      { ...WIRE, createdBy: null },
      {
        ...WIRE,
        series: { ...WIRE.series!, occurrence: "2026-12-09T13:00:00.000Z" },
      },
      {
        ...WIRE,
        series: {
          ...WIRE.series!,
          rule: { ...WIRE.series!.rule, byWeekday: [3, 5] },
        },
      },
    ]
    for (const change of changes) {
      const next = shareList(old, parse(change))
      expect(next[0]).not.toBe(old[0])
    }
  })

  test("a removed or added event gives a new array", () => {
    const old = parse(WIRE, OTHER)
    const fewer = shareList(old, parse(WIRE))
    expect(fewer).toHaveLength(1)
    expect(fewer[0]).toBe(old[0])
    const reordered = shareList(old, parse(OTHER, WIRE))
    expect(reordered).not.toBe(old)
    expect(reordered[0]).toBe(old[1])
  })

  test("without previous data the new data is used as is", () => {
    const next = parse(WIRE)
    expect(shareList(undefined, next)).toBe(next)
  })

  test("works as a query's structuralSharing", async () => {
    const client = new QueryClient()
    const key = ["events"]
    const run = async () => {
      await client.fetchQuery({
        queryKey: key,
        queryFn: async () => parse(WIRE, OTHER),
        structuralSharing: shareEvents,
        staleTime: 0,
      })
      return client.getQueryData(key)
    }
    const first = await run()
    expect(await run()).toBe(first)
  })
})
