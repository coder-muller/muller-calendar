import { describe, expect, test } from "bun:test"

import {
  RECENTS_MAX,
  readRecents,
  recentsKey,
  rememberRecent,
  type RecentEvent,
} from "./recent-events"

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
