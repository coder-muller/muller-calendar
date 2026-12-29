import { describe, expect, test } from "bun:test"

import {
  fillTemplate,
  adjacentRange,
  droppedLines,
  edit,
  enterRange,
  finalize,
  listKey,
  markSpans,
  plainState,
  rangesOf,
  templateFieldNames,
  templateState,
  type EditorState,
  type Side,
} from "@/lib/templates/fields"

/** Types `value` over the whole of a spot, as a person would after Tab. */
function fill(state: EditorState, side: Side, spot: number, value: string) {
  const range = rangesOf(state, side)[spot]
  if (!range) throw new Error(`no spot ${spot} in ${side}`)
  const text = state.text[side]
  return edit(
    state,
    side,
    text.slice(0, range.start) + value + text.slice(range.end),
    range.start + value.length
  )
}

function tpl(title: string, description: string) {
  return templateState({ title, description })
}

describe("templateFieldNames", () => {
  test("a name used in title and description counts once, title first", () => {
    expect(templateFieldNames("{B} {A}", "{A} e {C}")).toEqual(["B", "A", "C"])
  })

  test("unmatched, empty, over-long or multi-line braces stay plain text", () => {
    const long = "x".repeat(41)
    expect(templateFieldNames("{A", "B} {} {  } {" + long + "}")).toEqual([])
    expect(templateFieldNames("{Linha\nquebrada}", "")).toEqual([])
    expect(templateFieldNames("{ Cliente }", "")).toEqual(["Cliente"])
  })

  test("two markers with nothing between them make one field, not an always-empty first one", () => {
    expect(templateFieldNames("{A}{B}", "")).toEqual(["A"])
  })
})

describe("adjacent markers", () => {
  test("the first of two touching markers can be filled and keeps its value", () => {
    const state = tpl("{A}{B}", "")
    expect(state.text.title).toBe("A{B}")
    const next = fill(state, "title", 0, "x").state
    expect(next.values).toEqual({ A: "x" })
    expect(next.text.title).toBe("x{B}")
    expect(finalize(next).title).toBe("x{B}")
  })
})

describe("readBack and detach", () => {
  test("typing over an unfilled spot fills it instead of keeping its name", () => {
    const { state } = fill(tpl("Reunião {Cliente}", ""), "title", 0, "Ana")
    expect(state.values).toEqual({ Cliente: "Ana" })
    expect(rangesOf(state, "title")[0]?.filled).toBe(true)
  })

  test("emptying a filled spot selects its name again so the next key replaces it", () => {
    const filled = fill(tpl("Reunião {Cliente}", ""), "title", 0, "Ana").state
    const result = edit(filled, "title", "Reunião ", 8)
    expect(result.state.text.title).toBe("Reunião Cliente")
    expect(result.state.values.Cliente).toBe("")
    expect(result.selection).toEqual([8, 15])
  })

  test("editing the fixed text detaches the side instead of fighting the person", () => {
    const state = tpl("Reunião {Cliente}", "Local: {Local}")
    const result = edit(state, "title", "Reuniao Cliente", 5)
    expect(result.state.attached.title).toBe(false)
    expect(result.state.text.title).toBe("Reuniao Cliente")
    expect(rangesOf(result.state, "title")).toEqual([])
    // The other side keeps its spots.
    expect(rangesOf(result.state, "description")).toHaveLength(1)
  })

  test("a detached side saves exactly what was typed", () => {
    const state = edit(
      tpl("Reunião {Cliente}", ""),
      "title",
      " Livre ",
      3
    ).state
    expect(finalize(state, "Modelo").title).toBe("Livre")
  })

  test("a plain state is just text and never grows spots", () => {
    const state = edit(plainState("a", "b"), "description", "b {x}", 5).state
    expect(rangesOf(state, "description")).toEqual([])
    expect(finalize(state)).toEqual({ title: "a", description: "b {x}" })
  })

  test("typing in the second use of a name keeps the caret there, not at the end", () => {
    const state = tpl("", "{A} e {A}")
    const result = edit(state, "description", "A e Ax", 6)
    expect(result.state.text.description).toBe("Ax e Ax")
    expect(result.selection).toEqual([7, 7])
  })
})

describe("one value across title and description", () => {
  test("filling a name in the title shows it in the description too", () => {
    const state = tpl("Reunião {Cliente}", "Cliente: {Cliente}\nLocal: {Local}")
    const next = fill(state, "title", 0, "Ana").state
    expect(next.text.description).toBe("Cliente: Ana\nLocal: Local")
  })

  test("filling a name in the description shows it in the title too", () => {
    const state = tpl("Reunião {Cliente}", "Cliente: {Cliente}")
    const next = fill(state, "description", 0, "Bia").state
    expect(next.text.title).toBe("Reunião Bia")
  })
})

describe("lists", () => {
  const members = "Membros:\n• {Membro}"

  test("Enter in a filled item is left to the field and the next edit adds the marker", () => {
    const filled = fill(tpl("", members), "description", 0, "Ana").state
    const end = filled.text.description.length
    expect(listKey(filled, "Enter", end, end)).toBeNull()
    const next = edit(filled, "description", "Membros:\n• Ana\n", end + 1)
    expect(next.state.text.description).toBe("Membros:\n• Ana\n• ")
    const length = next.state.text.description.length
    expect(next.selection).toEqual([length, length])
  })

  test("numbered items are renumbered when one in the middle is deleted", () => {
    const state = tpl("", "Tarefas:\n1. {Ação}")
    const three = edit(
      fill(state, "description", 0, "A").state,
      "description",
      "Tarefas:\n1. A\n2. B\n3. C",
      23
    ).state
    expect(three.text.description).toBe("Tarefas:\n1. A\n2. B\n3. C")
    const next = edit(three, "description", "Tarefas:\n1. A\n3. C", 13).state
    expect(next.text.description).toBe("Tarefas:\n1. A\n2. C")
  })

  test("Enter on an empty item ends the list and lands on the next spot", () => {
    const state = tpl("", "• {Membro}\nLocal: {Local}")
    const two = edit(
      fill(state, "description", 0, "Ana").state,
      "description",
      "• Ana\n\nLocal: Local",
      6
    ).state
    expect(two.text.description).toBe("• Ana\n• \nLocal: Local")
    const result = listKey(two, "Enter", 8, 8)
    expect(result?.state.text.description).toBe("• Ana\nLocal: Local")
    const local = rangesOf(result!.state, "description")[1]
    expect(result?.selection).toEqual([local!.start, local!.end])
  })

  test("Enter on a list still showing its name only moves on to the next spot", () => {
    const state = tpl("", "• {Membro}\nLocal: {Local}")
    const result = listKey(state, "Enter", 2, 2)
    const local = rangesOf(state, "description")[1]!
    expect(result?.selection).toEqual([local.start, local.end])
    expect(result?.state.values).toEqual({})
  })

  test("Backspace at the start of an item joins it to the one above", () => {
    const state = tpl("", "• {Membro}")
    const two = edit(
      fill(state, "description", 0, "Ana").state,
      "description",
      "• Ana\n• Bia",
      11
    ).state
    // Caret right after the second marker.
    const result = listKey(two, "Backspace", 8, 8)
    expect(result?.state.text.description).toBe("• AnaBia")
    expect(result?.selection).toEqual([5, 5])
  })

  test("a list spot followed by trailing spaces is still a list, last spot included", () => {
    const state = tpl(
      "",
      "Acusação: \n1. {Acusação} \n\nDefesa: \n1. {Defesa} "
    )
    const lists = rangesOf(state, "description").map((r) => Boolean(r.list))
    expect(lists).toEqual([true, true])
    const filled = fill(state, "description", 1, "Bia").state
    const text = filled.text.description
    const end = text.length - 1
    const next = edit(
      filled,
      "description",
      text.slice(0, end) + "\n" + text.slice(end),
      end + 1
    )
    expect(next.state.text.description).toBe(
      "Acusação: \n1. Acusação \n\nDefesa: \n1. Bia\n2.  "
    )
  })

  test("Backspace elsewhere in an item is not taken over", () => {
    const state = tpl("", "• {Membro}")
    const two = edit(
      fill(state, "description", 0, "Ana").state,
      "description",
      "• Ana\n• Bia",
      11
    ).state
    expect(listKey(two, "Backspace", 10, 10)).toBeNull()
  })

  test("Backspace right after the first item's marker is swallowed so the description stays attached", () => {
    const state = fill(
      tpl("", "Participantes:\n• {Membro}\n\nPauta: {Pauta}"),
      "description",
      0,
      "Ana"
    ).state
    const start = rangesOf(state, "description")[0]!.start
    const result = listKey(state, "Backspace", start, start)
    expect(result?.selection).toEqual([start, start])
    expect(result?.state.text.description).toBe(state.text.description)
    expect(result?.state.attached.description).toBe(true)
  })

  test("Backspace at the start of an unfilled list never eats the marker into the saved text", () => {
    const state = tpl("", "Membros:\n• {Membro}")
    const start = rangesOf(state, "description")[0]!.start
    const result = listKey(state, "Backspace", start, start)
    expect(result?.state.text.description).toBe("Membros:\n• Membro")
    expect(result?.state.attached.description).toBe(true)
    expect(finalize(result!.state).description).toBe("")
  })

  test("Backspace at the start of a plain spot in the title is swallowed too", () => {
    const state = tpl("Reunião {Cliente}", "")
    const start = rangesOf(state, "title")[0]!.start
    const result = listKey(state, "Backspace", start, start, "title")
    expect(result?.selection).toEqual([start, start])
    expect(result?.state.attached.title).toBe(true)
  })

  test("Backspace inside a spot's text is left to the field", () => {
    const state = fill(tpl("Reunião {Cliente}", ""), "title", 0, "Ana").state
    const start = rangesOf(state, "title")[0]!.start
    expect(
      listKey(state, "Backspace", start + 2, start + 2, "title")
    ).toBeNull()
  })

  test("pasted lines become items with the template's marker", () => {
    const state = tpl("", "• {Membro}")
    const result = edit(state, "description", "• a\nb\nc", 7)
    expect(result.state.text.description).toBe("• a\n• b\n• c")
  })

  test("highlights cover each item's text and never the repeated markers", () => {
    const state = edit(
      fill(tpl("", "• {Membro}"), "description", 0, "Ana").state,
      "description",
      "• Ana\n• Bia",
      11
    ).state
    const text = state.text.description
    const spans = markSpans(rangesOf(state, "description"))
    expect(spans.map((span) => text.slice(span.start, span.end))).toEqual([
      "Ana",
      "Bia",
    ])
  })
})

describe("locating many spots", () => {
  test("thirty spots with a broken separator are given up on at once, not retried for every combination", () => {
    const names = Array.from({ length: 30 }, (_, index) => `{S${index}}`)
    const state = tpl(names.join(";"), "")
    // Twenty-five separators where twenty-nine are needed.
    const text = Array.from({ length: 26 }, (_, index) => `v${index}`).join(";")
    const result = edit(state, "title", text, 3)
    expect(result.state.attached.title).toBe(false)
    expect(result.state.text.title).toBe(text)
  })
})

describe("Tab between spots", () => {
  test("Tab goes to the next spot and Shift+Tab to the previous one", () => {
    const ranges = rangesOf(tpl("", "{A} {B} {C}"), "description")
    expect(adjacentRange(ranges, 0, 1, 1)).toBe(ranges[1])
    expect(adjacentRange(ranges, 2, 3, -1)).toBe(ranges[0])
  })

  test("a spot just selected is not the next stop of Tab, and none past the last", () => {
    const ranges = rangesOf(tpl("", "{A} {B}"), "description")
    const first = ranges[0]!
    expect(adjacentRange(ranges, first.start, first.end, 1)).toBe(ranges[1])
    const last = ranges[1]!
    expect(adjacentRange(ranges, last.start, last.end, 1)).toBeUndefined()
    expect(adjacentRange(ranges, first.start, first.end, -1)).toBeUndefined()
  })

  test("a list with many items is one stop: Tab inside it leaves the list", () => {
    const state = edit(
      fill(tpl("", "• {Membro}\nLocal: {Local}"), "description", 0, "Ana")
        .state,
      "description",
      "• Ana\n• Bia\nLocal: Local",
      11
    ).state
    const ranges = rangesOf(state, "description")
    expect(ranges).toHaveLength(2)
    const inside = 8
    expect(adjacentRange(ranges, inside, inside, 1)).toBe(ranges[1])
    expect(adjacentRange(ranges, inside, inside, -1)).toBeUndefined()
  })

  test("arriving at a list with an empty item puts the caret there, else at its end", () => {
    const list = rangesOf(
      fill(tpl("", "• {Membro}"), "description", 0, "Ana").state,
      "description"
    )[0]!
    expect(enterRange(list)).toEqual([list.end, list.end])
    const open = rangesOf(
      edit(
        fill(tpl("", "• {Membro}"), "description", 0, "Ana").state,
        "description",
        "• Ana\n",
        6
      ).state,
      "description"
    )[0]!
    const empty = open.list!.items.find((item) => item.start === item.end)!
    expect(enterRange(open)).toEqual([empty.start, empty.start])
  })
})

describe("finalize", () => {
  const description = "Participantes:\n• {Membro}\n\nPauta: {Pauta}"

  test("an empty list is dropped together with its label line", () => {
    const state = fill(tpl("", description), "description", 1, "Revisão").state
    expect(finalize(state).description).toBe("Pauta: Revisão")
  })

  test("an empty list's label goes even when ordinary text follows it", () => {
    const state = fill(
      tpl("", "Participantes:\n• {Membro}\nPauta: {Pauta}"),
      "description",
      1,
      "Revisão"
    ).state
    expect(finalize(state).description).toBe("Pauta: Revisão")
  })

  test("a filled list keeps its label and drops only its empty items", () => {
    const state = edit(
      fill(tpl("", description), "description", 0, "Ana").state,
      "description",
      "Participantes:\n• Ana\n• \n\nPauta: Pauta",
      21
    ).state
    expect(finalize(state).description).toBe("Participantes:\n• Ana")
  })

  test("a line is dropped only when all of its spots are empty", () => {
    const state = fill(
      tpl("", "De {Início} a {Fim}\nLocal: {Local}"),
      "description",
      0,
      "9h"
    ).state
    expect(finalize(state).description).toBe("De 9h a")
  })

  test("the title loses an empty spot with its separators and brackets", () => {
    const state = fill(
      tpl("Prazo: {Peça} ({Nº do processo})", ""),
      "title",
      0,
      "Contestação"
    ).state
    expect(finalize(state).title).toBe("Prazo: Contestação")
  })

  test("a title whose spots are all empty falls back to the template name", () => {
    const state = tpl("{Cliente}", "")
    expect(finalize(state, " Reunião ").title).toBe("Reunião")
  })

  test("droppedLines names the lines finalize leaves out, by start offset", () => {
    const state = fill(
      tpl("", "Cliente: {Cliente}\nLocal: {Local}"),
      "description",
      0,
      "Ana"
    ).state
    expect(state.text.description).toBe("Cliente: Ana\nLocal: Local")
    expect([...droppedLines(state)]).toEqual([13])
    expect(finalize(state).description).toBe("Cliente: Ana")
  })

  test("empty items of a half-filled list are dimmed as well as dropped", () => {
    const state = edit(
      fill(tpl("", "• {Membro}"), "description", 0, "Ana").state,
      "description",
      "• Ana\n",
      6
    ).state
    expect(state.text.description).toBe("• Ana\n• ")
    expect([...droppedLines(state)]).toEqual([6])
    expect(finalize(state).description).toBe("• Ana")
  })
})

describe("fillTemplate", () => {
  // Bug: a list field filled one item per line (the iOS form) lost the
  // template's bullets after the first item.
  test("a list field's lines become items with the template's marker", () => {
    const state = fillTemplate(
      templateState({
        title: "Reunião com {Cliente}",
        description: "Pauta:\n• {Item}",
      }),
      { Cliente: "Acme", Item: "Contrato\nPrazos" }
    )
    expect(finalize(state)).toEqual({
      title: "Reunião com Acme",
      description: "Pauta:\n• Contrato\n• Prazos",
    })
  })
})
