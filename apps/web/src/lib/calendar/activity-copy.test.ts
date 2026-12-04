import { describe, expect, test } from "bun:test"

import type { RecurrenceRule } from "api/calendar-recurrence"

import type { ActivityActor, ActivityChange, ActivityEntry } from "./activity"
import {
  actorLabel,
  dayLabel,
  describeEntry,
  describeLatest,
  describeRepeat,
  describeScope,
  describeTimeChange,
  formatRelative,
  groupByDay,
  recentActors,
} from "./activity-copy"

// Wednesday 2026-12-02, 15:00 local: "now" of every test.
const NOW = new Date(2026, 11, 2, 15, 0)

const ana: ActivityActor = { id: "u1", name: "Ana", image: null }
const bia: ActivityActor = { id: "u2", name: "Bia", image: null }

function entry(partial: Partial<ActivityEntry> = {}): ActivityEntry {
  return {
    id: "a1",
    action: "updated",
    at: NOW.toISOString(),
    actor: ana,
    scope: null,
    occurrence: null,
    changes: [],
    ...partial,
  }
}

const occurrence = {
  start: new Date(2026, 11, 12, 9).toISOString(),
  allDay: false,
}

const ago = (ms: number) => new Date(NOW.getTime() - ms)

const updated = (...changes: ActivityChange[]) =>
  describeEntry(entry({ changes }), NOW)

const deleted = (scope: ActivityEntry["scope"]) =>
  describeEntry(entry({ action: "deleted", scope, occurrence }), NOW)

const restored = (scope: ActivityEntry["scope"]) =>
  describeEntry(entry({ action: "restored", scope, occurrence }), NOW)

const edit = (scope: ActivityEntry["scope"]) =>
  describeScope(entry({ scope, occurrence }), NOW)

const timed = (day: number, from: number, to: number) => ({
  allDay: false,
  start: new Date(2026, 11, day, from).toISOString(),
  end: new Date(2026, 11, day, to).toISOString(),
})

describe("actorLabel", () => {
  test("is you for the viewer, the name for others, someone for nobody", () => {
    expect(actorLabel(ana, "u1")).toBe("Você")
    expect(actorLabel(ana, "u2")).toBe("Ana")
    expect(actorLabel(ana, null)).toBe("Ana")
    expect(actorLabel(null, "u1")).toBe("Alguém")
  })
})

describe("formatRelative", () => {
  test("counts minutes and hours while recent", () => {
    expect(formatRelative(ago(20_000), NOW)).toBe("agora")
    expect(formatRelative(ago(5 * 60_000), NOW)).toBe("há 5 min")
    expect(formatRelative(ago(59 * 60_000), NOW)).toBe("há 59 min")
    expect(formatRelative(ago(2 * 3_600_000 + 60_000), NOW)).toBe("há 2 h")
  })

  test("falls back to the clock from six hours on", () => {
    expect(formatRelative(new Date(2026, 11, 2, 8, 5), NOW)).toBe("08:05")
    expect(formatRelative(new Date(2026, 11, 1, 14, 32), NOW)).toBe("14:32")
  })

  test("a clock slightly ahead still reads as now", () => {
    expect(formatRelative(new Date(NOW.getTime() + 5_000), NOW)).toBe("agora")
  })
})

describe("dayLabel", () => {
  test("names today and yesterday, dates the rest", () => {
    expect(dayLabel(NOW, NOW)).toBe("Hoje")
    expect(dayLabel(new Date(2026, 11, 1, 23), NOW)).toBe("Ontem")
    expect(dayLabel(new Date(2026, 10, 25, 9), NOW)).toBe("qua., 25 de nov.")
  })

  test("adds the year only when it is not the current one", () => {
    expect(dayLabel(new Date(2025, 11, 3, 9), NOW)).toBe(
      "qua., 3 de dez. de 2025"
    )
  })
})

describe("groupByDay", () => {
  test("splits newest-first entries by local day, keeping their order", () => {
    const entries = [
      entry({ id: "1", at: new Date(2026, 11, 2, 14).toISOString() }),
      entry({ id: "2", at: new Date(2026, 11, 2, 9).toISOString() }),
      entry({ id: "3", at: new Date(2026, 11, 1, 18).toISOString() }),
    ]
    expect(
      groupByDay(entries, NOW).map((group) => [
        group.key,
        group.label,
        group.entries.map((item) => item.id),
      ])
    ).toEqual([
      ["2026-12-02", "Hoje", ["1", "2"]],
      ["2026-12-01", "Ontem", ["3"]],
    ])
  })

  test("no entries, no groups", () => {
    expect(groupByDay([], NOW)).toEqual([])
  })
})

describe("describeEntry", () => {
  test("created", () => {
    expect(describeEntry(entry({ action: "created" }), NOW)).toBe(
      "criou o evento"
    )
  })

  test("one change gets its own verb", () => {
    expect(updated({ field: "title", from: "a", to: "b" })).toBe(
      "renomeou o evento"
    )
    expect(
      updated({
        field: "time",
        from: { allDay: true, start: "2026-12-02", end: "2026-12-02" },
        to: { allDay: true, start: "2026-12-03", end: "2026-12-03" },
      })
    ).toBe("mudou o horário")
    expect(updated({ field: "calendar", from: null, to: null })).toBe(
      "moveu para outro calendário"
    )
    expect(
      updated({
        field: "recurrence",
        from: null,
        to: null,
        fromAnchor: "2026-12-02",
        toAnchor: "2026-12-02",
      })
    ).toBe("mudou a repetição")
    expect(updated({ field: "description" })).toBe("editou a descrição")
  })

  test("links say whether they were added, removed or both", () => {
    const link = "https://meet.google.com/abc"
    expect(updated({ field: "links", added: [link], removed: [] })).toBe(
      "adicionou um link"
    )
    expect(updated({ field: "links", added: [link, link], removed: [] })).toBe(
      "adicionou links"
    )
    expect(updated({ field: "links", added: [], removed: [link] })).toBe(
      "removeu um link"
    )
    expect(updated({ field: "links", added: [link], removed: [link] })).toBe(
      "alterou os links"
    )
  })

  test("several changes, or none to name, are a plain edit", () => {
    expect(
      updated({ field: "title", from: "a", to: "b" }, { field: "description" })
    ).toBe("editou o evento")
    expect(updated()).toBe("editou o evento")
  })

  test("deletions name what went", () => {
    expect(deleted("this")).toBe("excluiu a ocorrência de 12 de dez.")
    expect(deleted("following")).toBe(
      "excluiu as ocorrências a partir de 12 de dez."
    )
    expect(deleted("all")).toBe("excluiu a série")
    expect(deleted(null)).toBe("excluiu o evento")
  })

  test("restorations mirror them", () => {
    expect(restored(null)).toBe("restaurou o evento")
    expect(restored("this")).toBe("restaurou a ocorrência de 12 de dez.")
    expect(restored("all")).toBe("restaurou a série")
  })

  test("an all-day occurrence is read as a local date, not a UTC instant", () => {
    expect(
      describeEntry(
        entry({
          action: "deleted",
          scope: "this",
          occurrence: { start: "2026-12-12", allDay: true },
        }),
        NOW
      )
    ).toBe("excluiu a ocorrência de 12 de dez.")
  })
})

describe("describeScope", () => {
  test("only edits of part of a series have a chip", () => {
    expect(edit("this")).toBe("Só em 12 de dez.")
    expect(edit("following")).toBe("De 12 de dez. em diante")
    expect(edit("all")).toBeNull()
    expect(edit(null)).toBeNull()
  })

  test("deletions carry their scope in the sentence instead", () => {
    expect(
      describeScope(
        entry({ action: "deleted", scope: "this", occurrence }),
        NOW
      )
    ).toBeNull()
  })

  test("without a date there is nothing to show", () => {
    expect(describeScope(entry({ scope: "this" }), NOW)).toBeNull()
  })
})

describe("describeLatest", () => {
  test("reads who and when", () => {
    const at = new Date(NOW.getTime() - 2 * 60_000).toISOString()
    expect(describeLatest(entry({ at }), null, NOW)).toBe(
      "Editado por Ana · há 2 min"
    )
    expect(describeLatest(entry({ at }), "u1", NOW)).toBe(
      "Editado por você · há 2 min"
    )
    expect(describeLatest(entry({ at, actor: null }), "u1", NOW)).toBe(
      "Editado por alguém · há 2 min"
    )
  })

  test("a creation long ago names its day", () => {
    const at = new Date(2026, 11, 1, 9).toISOString()
    expect(describeLatest(entry({ action: "created", at }), null, NOW)).toBe(
      "Criado por Ana · ontem"
    )
    const older = new Date(2026, 10, 20, 9).toISOString()
    expect(
      describeLatest(entry({ action: "created", at: older }), null, NOW)
    ).toBe("Criado por Ana · 20 de nov.")
  })
})

describe("recentActors", () => {
  test("lists each person once, most recent first, up to the limit", () => {
    const entries = [
      entry({ actor: ana }),
      entry({ actor: bia }),
      entry({ actor: ana }),
      entry({ actor: null }),
      entry({ actor: { id: "u3", name: "Caio", image: null } }),
    ]
    expect(recentActors(entries, 3)).toEqual([ana, bia, null])
    expect(recentActors(entries, 10)).toHaveLength(4)
    expect(recentActors([], 3)).toEqual([])
  })
})

describe("describeTimeChange", () => {
  test("the same day drops the repeated date on the new side", () => {
    expect(describeTimeChange(timed(3, 14, 15), timed(3, 15, 16), NOW)).toEqual(
      {
        from: "qui., 3 de dez. · 14:00 – 15:00",
        to: "15:00 – 16:00",
      }
    )
  })

  test("another day keeps both dates", () => {
    expect(describeTimeChange(timed(3, 14, 15), timed(4, 14, 15), NOW)).toEqual(
      {
        from: "qui., 3 de dez. · 14:00 – 15:00",
        to: "sex., 4 de dez. · 14:00 – 15:00",
      }
    )
  })

  test("all-day ends on its last day, inclusive", () => {
    const allDay = { allDay: true, start: "2026-12-03", end: "2026-12-05" }
    expect(describeTimeChange(allDay, timed(3, 9, 10), NOW)).toEqual({
      from: "qui., 3 de dez. – sáb., 5 de dez. · Dia inteiro",
      to: "qui., 3 de dez. · 09:00 – 10:00",
    })
  })

  test("a timed event that becomes all-day on the same day says so", () => {
    const allDay = { allDay: true, start: "2026-12-03", end: "2026-12-03" }
    expect(describeTimeChange(timed(3, 9, 10), allDay, NOW).to).toBe(
      "Dia inteiro"
    )
  })

  test("an event across days reads from start to end", () => {
    const across = {
      allDay: false,
      start: new Date(2026, 11, 3, 22).toISOString(),
      end: new Date(2026, 11, 4, 2).toISOString(),
    }
    expect(describeTimeChange(across, timed(3, 9, 10), NOW).from).toBe(
      "qui., 3 de dez., 22:00 – sex., 4 de dez., 02:00"
    )
  })
})

describe("describeRepeat", () => {
  test("no rule is not repeating", () => {
    expect(describeRepeat(null, "2026-12-02")).toBe("Não repete")
  })

  test("a rule is described", () => {
    expect(
      describeRepeat(
        { freq: "daily", interval: 1, ends: { kind: "never" } },
        "2026-12-02"
      )
    ).toBe("Todo dia")
  })

  test("each side is described from its own anchor", () => {
    const monthly: RecurrenceRule = {
      freq: "monthly",
      interval: 1,
      ends: { kind: "never" },
      monthly: { kind: "day" },
    }
    const before = describeRepeat(monthly, "2026-12-05")
    const after = describeRepeat(monthly, "2026-12-20")
    expect(before).not.toBe(after)
    expect(before).toContain("5")
    expect(after).toContain("20")
    // An instant is read as the local day it falls on.
    expect(
      describeRepeat(monthly, new Date(2026, 11, 5, 9).toISOString())
    ).toBe(before)
  })
})
