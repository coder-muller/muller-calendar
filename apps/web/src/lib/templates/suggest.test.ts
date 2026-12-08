import { describe, expect, test } from "bun:test"

import type { Calendar } from "@/lib/calendar/types"
import {
  matchTemplates,
  parseTitleQuery,
  sortTemplates,
} from "@/lib/templates/suggest"
import type { Template } from "@/lib/templates/types"

function template(patch: Partial<Template>): Template {
  return {
    id: "t",
    name: patch.id ?? "t",
    title: "",
    description: "",
    calendarId: null,
    useCount: 0,
    lastUsedAt: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...patch,
  }
}

const calendar = (id: string, name: string): Calendar => ({
  id,
  name,
  color: "blue",
  visibility: "space",
  kind: "standard",
  isMine: true,
  hidden: false,
  canEdit: true,
  canDelete: true,
  access: "write",
})

const calendars = [calendar("c1", "Comercial"), calendar("c2", "Pessoal")]

describe("sortTemplates", () => {
  test("puts the most used first, then the most recent, then by name", () => {
    const list = [
      template({ id: "a", name: "Zeta", useCount: 1 }),
      template({ id: "b", name: "Beta", useCount: 5 }),
      template({
        id: "c",
        name: "Gama",
        useCount: 1,
        lastUsedAt: "2026-02-01T00:00:00.000Z",
      }),
      template({ id: "d", name: "Alfa", useCount: 1 }),
    ]
    expect(sortTemplates(list).map((item) => item.id)).toEqual([
      "b",
      "c",
      "d",
      "a",
    ])
  })

  test("does not reorder the array the query handed over", () => {
    const list = [
      template({ id: "a", useCount: 0 }),
      template({ id: "b", useCount: 9 }),
    ]
    sortTemplates(list)
    expect(list.map((item) => item.id)).toEqual(["a", "b"])
  })
})

describe("parseTitleQuery", () => {
  test("opens the list in slash mode as soon as the title starts with /", () => {
    expect(parseTitleQuery("/")).toEqual({ mode: "slash", query: "" })
    expect(parseTitleQuery("/ reu ")).toEqual({ mode: "slash", query: "reu" })
  })

  test("does not suggest from a single letter or a slash in the middle", () => {
    expect(parseTitleQuery("r")).toBeNull()
    expect(parseTitleQuery("")).toBeNull()
    expect(parseTitleQuery("a/b")).toEqual({ mode: "plain", query: "a/b" })
  })
})

describe("matchTemplates", () => {
  const list = [
    template({
      id: "1",
      name: "Reunião semanal",
      calendarId: "c1",
      useCount: 2,
    }),
    template({ id: "2", name: "Almoço", calendarId: "c2", useCount: 9 }),
    template({
      id: "3",
      name: "Reunião de cliente",
      calendarId: "c1",
      useCount: 7,
    }),
  ]

  test("finds a name without accents or case, most used first", () => {
    const found = matchTemplates(list, calendars, "REUNIAO")
    expect(found.map((item) => item.template.id)).toEqual(["3", "1"])
    expect(found[0]?.ranges).toEqual([[0, 7]])
  })

  test("finds a template by its calendar's name", () => {
    const found = matchTemplates(list, calendars, "pessoal")
    expect(found.map((item) => item.template.id)).toEqual(["2"])
  })

  test("lists everything for an empty query", () => {
    expect(matchTemplates(list, calendars, "")).toHaveLength(3)
  })

  test("keeps a template whose calendar is gone, without a dot", () => {
    const orphan = [template({ id: "x", name: "Solto", calendarId: "gone" })]
    const [match] = matchTemplates(orphan, calendars, "solto")
    expect(match?.calendar).toBeUndefined()
  })
})
