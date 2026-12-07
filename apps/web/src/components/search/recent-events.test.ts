import { describe, expect, test } from "bun:test"

import {
  RECENTS_MAX,
  clearAllRecents,
  readRecents,
  reconcileRecents,
  recentsKey,
  rememberRecent,
  toRecent,
  recentToEvent,
  type RecentEvent,
} from "./recent-events"
import type { CalendarEvent } from "@/lib/calendar/types"

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

const recent = (id: string): RecentEvent => ({
  id,
  eventId: id,
  calendarId: "c1",
  title: `Evento ${id}`,
  start: "2026-12-08T13:00:00.000Z",
  end: "2026-12-08T14:00:00.000Z",
  allDay: false,
  links: [],
})

describe("recents", () => {
  test("newest first, once each, at most four", () => {
    const storage = memory()
    for (const id of ["a", "b", "c", "d", "e", "c"]) {
      rememberRecent("u", "s", recent(id), storage)
    }
    const ids = readRecents("u", "s", storage).map((item) => item.id)
    expect(ids).toEqual(["c", "e", "d", "b"])
    expect(ids.length).toBe(RECENTS_MAX)
  })

  test("another account or space never sees them", () => {
    const storage = memory()
    rememberRecent("u1", "s1", recent("a"), storage)
    expect(readRecents("u2", "s1", storage)).toEqual([])
    expect(readRecents("u1", "s2", storage)).toEqual([])
    expect(readRecents("u1", "s1", storage)).toHaveLength(1)
  })

  test("garbage in storage is ignored", () => {
    expect(
      readRecents("u", "s", memory({ [recentsKey("u", "s")]: "{" }))
    ).toEqual([])
    expect(
      readRecents(
        "u",
        "s",
        memory({ [recentsKey("u", "s")]: '[{"id":1},null]' })
      )
    ).toEqual([])
  })

  test("a storage that throws or is missing does not break anything", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied")
      },
      setItem: () => {
        throw new Error("denied")
      },
    }
    expect(readRecents("u", "s", broken)).toEqual([])
    expect(rememberRecent("u", "s", recent("a"), broken)).toHaveLength(1)
    expect(readRecents("u", "s", null)).toEqual([])
  })
})

describe("recents safety", () => {
  test("only http(s) links survive a read", () => {
    const key = recentsKey("u", "s")
    const stored = {
      ...recent("a"),
      links: [
        "javascript://meet.google.com/%0Aalert(1)",
        "https://zoom.us/j/1",
      ],
    }
    const storage = memory({ [key]: JSON.stringify([stored]) })
    expect(readRecents("u", "s", storage)[0]?.links).toEqual([
      "https://zoom.us/j/1",
    ])
  })

  test("clearAllRecents removes every recents key and nothing else", () => {
    const data = new Map([
      [recentsKey("u", "s1"), "[]"],
      [recentsKey("v", "s2"), "[]"],
      ["other", "keep"],
    ])
    const storage = {
      get length() {
        return data.size
      },
      key: (index: number) => [...data.keys()][index] ?? null,
      removeItem: (key: string) => void data.delete(key),
    }
    clearAllRecents(storage)
    expect([...data.keys()]).toEqual(["other"])
  })
})

const fresh = (id: string, over: Partial<CalendarEvent> = {}) => ({
  ...recentToEvent(recent(id)),
  ...over,
})

describe("reconcileRecents", () => {
  test("a moved or renamed event shows its current calendar and title, not the snapshot's", () => {
    const moved = fresh("a", { calendarId: "c2", title: "Novo" })
    const [row] = reconcileRecents([recent("a")], () => ({
      state: "found",
      event: moved,
    }))
    expect(row?.event).toBe(moved)
    expect(row?.recent).toEqual(toRecent(moved))
    expect(row?.recent.calendarId).toBe("c2")
  })

  test("an event known to be gone is dropped, the others keep their order", () => {
    const rows = reconcileRecents(
      [recent("a"), recent("b"), recent("c")],
      (item) =>
        item.id === "b"
          ? { state: "missing" }
          : { state: "found", event: fresh(item.id) }
    )
    expect(rows.map((row) => row.recent.id)).toEqual(["a", "c"])
  })

  test("while the window is loading the snapshot stays instead of vanishing", () => {
    const [row] = reconcileRecents([recent("a")], () => ({ state: "pending" }))
    expect(row?.recent).toEqual(recent("a"))
    expect(row?.event.canEdit).toBe(false)
  })
})
