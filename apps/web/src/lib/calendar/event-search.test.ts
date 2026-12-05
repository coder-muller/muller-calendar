import { describe, expect, test } from "bun:test"
import { searchTerms } from "api/calendar-shared"

import {
  displayLink,
  explainMatch,
  shortDay,
  snippetAround,
  termRanges,
} from "./event-search"

const marked = (text: string, ranges: readonly (readonly [number, number])[]) =>
  ranges.map(([start, end]) => text.slice(start, end))

describe("termRanges", () => {
  test("joins overlapping occurrences of a term", () => {
    expect(termRanges("banana", ["ana"])).toEqual([[1, 6]])
  })

  test("ignores case and accents and indexes the original text", () => {
    const text = "Reunião de AÇÃO e Ação"
    const ranges = termRanges(text, searchTerms("acao"))
    expect(marked(text, ranges)).toEqual(["AÇÃO", "Ação"])
  })

  test("merges overlapping and adjacent terms", () => {
    const text = "planejamento anual"
    const ranges = termRanges(text, searchTerms("plan lane ual"))
    expect(marked(text, ranges)).toEqual(["plane", "ual"])
    expect(termRanges("abcd", ["ab", "bc"])).toEqual([[0, 3]])
  })

  test("stays aligned after emoji and other astral characters", () => {
    const text = "🎉🎉 Festa 🎂 𐐀ção bolo"
    const ranges = termRanges(text, searchTerms("festa cao bolo"))
    expect(marked(text, ranges)).toEqual(["Festa", "ção", "bolo"])
  })

  test("a letter whose lowercase is longer does not shift what follows", () => {
    const text = "İstanbul café"
    const ranges = termRanges(text, searchTerms("cafe"))
    expect(marked(text, ranges)).toEqual(["café"])
  })

  test("no match, empty text and empty terms give no ranges", () => {
    expect(termRanges("abc", ["x"])).toEqual([])
    expect(termRanges("", ["a"])).toEqual([])
    expect(termRanges("abc", [""])).toEqual([])
  })
})

describe("snippetAround", () => {
  test("keeps a short text whole", () => {
    expect(snippetAround("curto texto", [[6, 11]])).toEqual({
      text: "curto texto",
      ranges: [[6, 11]],
    })
  })

  test("cuts around the first hit with ellipses and shifts the ranges", () => {
    const text = `${"a ".repeat(100)}ALVO${" b".repeat(100)}`
    const at = text.indexOf("ALVO")
    const snippet = snippetAround(text, [[at, at + 4]])
    expect(snippet.text.startsWith("…")).toBe(true)
    expect(snippet.text.endsWith("…")).toBe(true)
    expect(marked(snippet.text, snippet.ranges)).toEqual(["ALVO"])
  })

  test("does not split an astral character at the cut", () => {
    const text = `${"🎉".repeat(60)}alvo${"🎉".repeat(60)}`
    const at = text.indexOf("alvo")
    const snippet = snippetAround(text, [[at, at + 4]])
    expect(snippet.text).not.toMatch(/(^|…)[\uDC00-\uDFFF]/)
    expect(marked(snippet.text, snippet.ranges)).toEqual(["alvo"])
  })
})

describe("explainMatch", () => {
  const event = {
    title: "Kickoff Padaria",
    description: "Alinhar o escopo com a equipe",
    links: ["https://www.meet.google.com/abc-defg"],
  }

  test("title when it holds every term", () => {
    const why = explainMatch(event, "Clientes", searchTerms("padaria kick"))
    expect(why.field).toBe("title")
    expect(why.snippet).toBeUndefined()
  })

  test("description, with a snippet", () => {
    const why = explainMatch(event, "Clientes", searchTerms("padaria escopo"))
    expect(why.field).toBe("description")
    expect(why.snippet?.text).toBe("Alinhar o escopo com a equipe")
    expect(marked(why.snippet?.text ?? "", why.snippet?.ranges ?? [])).toEqual([
      "escopo",
    ])
    expect(why.titleRanges.length).toBe(1)
  })

  test("link, shown without scheme and www", () => {
    const why = explainMatch(event, "Clientes", searchTerms("padaria abc-defg"))
    expect(why.field).toBe("link")
    expect(why.snippet?.text).toBe("meet.google.com/abc-defg")
    expect(marked(why.snippet?.text ?? "", why.snippet?.ranges ?? [])).toEqual([
      "abc-defg",
    ])
  })

  test("calendar when nothing else holds the term", () => {
    const why = explainMatch(event, "Clientes", searchTerms("padaria clientes"))
    expect(why.field).toBe("calendar")
    expect(why.snippet?.text).toBe("Clientes")
  })
})

describe("displayLink", () => {
  test("drops the scheme and www", () => {
    expect(displayLink("https://www.zoom.us/j/1")).toBe("zoom.us/j/1")
    expect(displayLink("http://a.com")).toBe("a.com")
  })
})

describe("shortDay", () => {
  const today = new Date(2026, 11, 5, 15, 30)

  test("today, tomorrow and yesterday", () => {
    expect(shortDay(new Date(2026, 11, 5, 9), today)).toBe("Hoje")
    expect(shortDay(new Date(2026, 11, 6), today)).toBe("Amanhã")
    expect(shortDay(new Date(2026, 11, 4, 23), today)).toBe("Ontem")
  })

  test("other days of the year have no year", () => {
    const label = shortDay(new Date(2026, 11, 8), today)
    expect(label).toMatch(/^ter\.?,? 8 dez\.?$/)
  })

  test("other years carry the year", () => {
    expect(shortDay(new Date(2025, 11, 8), today)).toMatch(
      /^seg\.?,? 8 dez\.? 2025$/
    )
  })
})
