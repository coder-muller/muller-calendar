import { describe, expect, test } from "bun:test"

import { fold, matchCommand } from "./command-match"

describe("fold", () => {
  test("drops accents and case without changing the length", () => {
    expect(fold("Configurações")).toBe("configuracoes")
    expect(fold("Sessões").length).toBe("Sessões".length)
  })
})

describe("matchCommand", () => {
  test("ignores accents and case", () => {
    expect(matchCommand("SESSOES", "Sessões")).not.toBeNull()
    expect(matchCommand("calendario", "Novo calendário")).not.toBeNull()
  })

  test("returns null for an empty query or a missing word", () => {
    expect(matchCommand("", "Novo evento")).toBeNull()
    expect(matchCommand("   ", "Novo evento")).toBeNull()
    expect(matchCommand("xyz", "Novo evento", ["criar"])).toBeNull()
    expect(matchCommand("novo xyz", "Novo evento")).toBeNull()
  })

  test("ranks label word start over label substring over keyword", () => {
    const start = matchCommand("ev", "Novo evento", ["criar"])!
    const inside = matchCommand("vent", "Novo evento", ["criar"])!
    const keyword = matchCommand("cri", "Novo evento", ["criar"])!
    expect(start.score).toBeGreaterThan(inside.score)
    expect(inside.score).toBeGreaterThan(keyword.score)
    expect(keyword.score).toBeGreaterThan(0)
  })

  test("a label that starts with the word beats one that merely has it", () => {
    const first = matchCommand("tema", "Tema escuro")!
    const second = matchCommand("tema", "Mudar tema…")!
    expect(first.score).toBeGreaterThan(second.score)
  })

  test("is strong only when every word starts a word of the label", () => {
    expect(matchCommand("nov ev", "Novo evento")!.strong).toBe(true)
    expect(matchCommand("vent", "Novo evento")!.strong).toBe(false)
    expect(matchCommand("criar", "Novo evento", ["criar"])!.strong).toBe(false)
  })

  test("finds synonyms through keywords, accent-insensitive", () => {
    expect(matchCommand("reuniao", "Novo evento", ["reunião"])).not.toBeNull()
    expect(
      matchCommand("escuro", "Mudar tema…", ["modo escuro"])
    ).not.toBeNull()
  })

  test("highlights the matched label ranges", () => {
    expect(matchCommand("ev", "Novo evento")!.ranges).toEqual([[5, 7]])
    expect(matchCommand("nov ev", "Novo evento")!.ranges).toEqual([
      [0, 3],
      [5, 7],
    ])
    expect(matchCommand("no n", "Novo evento")!.ranges).toEqual([[0, 2]])
  })

  test("maps ranges back onto accented labels", () => {
    const match = matchCommand("sess", "Sessões")!
    expect(match.ranges).toEqual([[0, 4]])
    const inner = matchCommand("calend", "Novo calendário")!
    expect(inner.ranges).toEqual([[5, 11]])
  })

  test("a keyword-only hit has no highlight", () => {
    expect(matchCommand("criar", "Novo evento", ["criar"])!.ranges).toEqual([])
  })
})
