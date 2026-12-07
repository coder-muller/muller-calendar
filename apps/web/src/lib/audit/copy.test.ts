import { describe, expect, test } from "bun:test"

import {
  AUDIT_ACTIONS,
  type AuditDetails,
  type WireAuditEntry,
} from "api/audit-shared"

import {
  describeAudit,
  describeChanges,
  describeFacts,
  describeMeta,
  describeParties,
  formatStamp,
  groupAuditByDay,
  sentenceText,
} from "./copy"

// Saturday 2026-12-05, 15:00 local: "now" of every test.
const NOW = new Date(2026, 11, 5, 15, 0)

const ana = { id: "u1", name: "Ana Souza", image: null }

function entry(partial: Partial<WireAuditEntry> = {}): WireAuditEntry {
  return {
    id: "a1",
    action: "event.delete",
    domain: "event",
    risk: "medium",
    at: NOW.toISOString(),
    actor: ana,
    target: { id: "e1", label: "Reunião semanal" },
    details: {},
    ...partial,
  }
}

describe("describeAudit", () => {
  test("reads as actor, verb and target", () => {
    const sentence = describeAudit(entry(), null)
    expect(sentence).toEqual({
      actor: "Ana Souza",
      verb: "excluiu o evento",
      target: "Reunião semanal",
    })
    expect(sentenceText(sentence)).toBe(
      "Ana Souza excluiu o evento Reunião semanal"
    )
  })

  test("the viewer is Você; a gone person is Alguém", () => {
    expect(describeAudit(entry(), "u1").actor).toBe("Você")
    expect(describeAudit(entry({ actor: null }), "u1").actor).toBe("Alguém")
  })

  test("an action with no target has none in the sentence", () => {
    const sentence = describeAudit(
      entry({ action: "member.join", target: null }),
      null
    )
    expect(sentenceText(sentence)).toBe("Ana Souza entrou no espaço")
  })

  test("a refused invitation leaves out the person's own e-mail", () => {
    const sentence = describeAudit(
      entry({
        action: "invitation.reject",
        target: { id: "i1", label: "ana@example.com" },
      }),
      null
    )
    expect(sentenceText(sentence)).toBe("Ana Souza recusou o convite")
  })

  test("every action of the catalog has its own verb", () => {
    for (const action of Object.keys(AUDIT_ACTIONS)) {
      const { verb } = describeAudit(entry({ action }), null)
      expect(verb).not.toBe("fez uma alteração")
    }
  })

  test("an unknown action still reads", () => {
    const sentence = describeAudit(entry({ action: "robot.explode" }), null)
    expect(sentenceText(sentence)).toBe(
      "Ana Souza fez uma alteração Reunião semanal"
    )
  })
})

function deletedCount(n: number) {
  return describeMeta({ action: "calendar.delete", details: { count: n } })
    .count
}

function at(day: number, hour: number) {
  return new Date(2026, 11, day, hour).toISOString()
}

describe("describeMeta", () => {
  test("calendar, scope and count", () => {
    const details: AuditDetails = {
      calendar: { id: "c1", name: "Trabalho", color: "blue" },
      scope: "following",
    }
    expect(describeMeta({ action: "event.update", details })).toEqual({
      calendar: { id: "c1", name: "Trabalho", color: "blue" },
      scope: "Esta e as próximas",
      count: null,
    })
    expect(
      describeMeta({ action: "event.update", details: { scope: "this" } }).scope
    ).toBe("Só esta ocorrência")
    expect(
      describeMeta({ action: "event.update", details: { scope: "all" } }).scope
    ).toBe("Toda a série")
  })

  test("a deleted calendar counts the events it took", () => {
    expect(deletedCount(12)).toBe("12 eventos")
    expect(deletedCount(1)).toBe("1 evento")
    expect(deletedCount(0)).toBe("0 eventos")
  })
})

describe("groupAuditByDay", () => {
  test("splits by local day, newest first, with the app's day labels", () => {
    const days = groupAuditByDay(
      [
        entry({ id: "1", at: at(5, 14) }),
        entry({ id: "2", at: at(5, 9) }),
        entry({ id: "3", at: at(4, 18) }),
        entry({ id: "4", at: at(1, 8) }),
      ],
      NOW
    )
    expect(days.map((day) => day.label)).toEqual([
      "Hoje",
      "Ontem",
      "ter., 1 de dez.",
    ])
    expect(days.map((day) => day.entries.map((item) => item.id))).toEqual([
      ["1", "2"],
      ["3"],
      ["4"],
    ])
  })

  test("another year shows the year", () => {
    const [day] = groupAuditByDay(
      [entry({ at: new Date(2025, 2, 3, 10).toISOString() })],
      NOW
    )
    expect(day?.label).toContain("2025")
  })
})

describe("formatStamp", () => {
  test("the full date, to the second", () => {
    const text = formatStamp(new Date(2026, 11, 5, 14, 32, 8))
    expect(text).toContain("5 de dezembro de 2026")
    expect(text.endsWith(", 14:32:08")).toBe(true)
  })
})

describe("describeChanges", () => {
  test("a rename, a move between calendars and a color", () => {
    expect(
      describeChanges(
        {
          changes: [
            { field: "title", from: "Reunião", to: "Reunião semanal" },
            {
              field: "calendar",
              from: { id: "c1", name: "Trabalho" },
              to: null,
            },
            { field: "color", from: "blue", to: "rose" },
          ],
        },
        NOW
      )
    ).toEqual([
      {
        kind: "swap",
        label: "Título",
        from: "Reunião",
        to: "Reunião semanal",
      },
      {
        kind: "swap",
        label: "Calendário",
        from: "Trabalho",
        to: "Outro calendário",
      },
      { kind: "swap", label: "Cor", from: "Azul", to: "Rosa" },
    ])
  })

  test("a time change reuses the history's wording", () => {
    const [view] = describeChanges(
      {
        changes: [
          {
            field: "time",
            from: {
              allDay: false,
              start: new Date(2026, 11, 7, 9).toISOString(),
              end: new Date(2026, 11, 7, 10).toISOString(),
            },
            to: {
              allDay: false,
              start: new Date(2026, 11, 7, 14).toISOString(),
              end: new Date(2026, 11, 7, 15).toISOString(),
            },
          },
        ],
      },
      NOW
    )
    expect(view).toEqual({
      kind: "swap",
      label: "Horário",
      from: "seg., 7 de dez. · 09:00 – 10:00",
      to: "14:00 – 15:00",
    })
  })

  test("a repetition that went away", () => {
    const [view] = describeChanges(
      {
        changes: [
          {
            field: "recurrence",
            from: { freq: "daily", interval: 1, ends: { kind: "never" } },
            to: null,
            fromAnchor: "2026-12-07",
            toAnchor: "2026-12-07",
          },
        ],
      },
      NOW
    )
    expect(view).toMatchObject({
      kind: "swap",
      label: "Repetição",
      to: "Não repete",
    })
  })

  test("a description only says it was edited, never its text", () => {
    expect(
      describeChanges({ changes: [{ field: "description" }] }, NOW)
    ).toEqual([{ kind: "note", label: "Descrição", text: "Texto editado" }])
  })

  test("links name their service", () => {
    expect(
      describeChanges(
        {
          changes: [
            {
              field: "links",
              added: ["https://meet.google.com/abc-defg-hij"],
              removed: ["https://example.com/doc"],
            },
          ],
        },
        NOW
      )
    ).toEqual([
      {
        kind: "list",
        label: "Links",
        added: ["Google Meet"],
        removed: ["example.com"],
      },
    ])
  })

  test("permissions use the editor's names, unknown ones stay raw", () => {
    expect(
      describeChanges(
        {
          changes: [
            {
              field: "permissions",
              added: ["audit.read"],
              removed: ["old.thing"],
            },
          ],
        },
        NOW
      )
    ).toEqual([
      {
        kind: "list",
        label: "Permissões",
        added: ["Ver auditoria"],
        removed: ["old.thing"],
      },
    ])
  })

  test("calendar access lists the overall change, then each calendar", () => {
    expect(
      describeChanges(
        {
          changes: [
            {
              field: "calendarAccess",
              from: "all",
              to: "restricted",
              calendars: [
                {
                  calendar: { id: "c1", name: "Trabalho" },
                  from: "write",
                  to: "hidden",
                },
              ],
            },
          ],
        },
        NOW
      )
    ).toEqual([
      {
        kind: "swap",
        label: "Acesso",
        from: "Todos os calendários",
        to: "Só alguns calendários",
      },
      { kind: "swap", label: "Trabalho", from: "Cria e edita", to: "Não vê" },
    ])
    // Same overall access: only the calendars that moved.
    const [only] = describeChanges(
      {
        changes: [
          {
            field: "calendarAccess",
            from: "restricted",
            to: "restricted",
            calendars: [
              {
                calendar: { id: "c1", name: "Trabalho" },
                from: "hidden",
                to: "read",
              },
            ],
          },
        ],
      },
      NOW
    )
    expect(only).toMatchObject({ label: "Trabalho", to: "Só vê" })
  })

  test("holidays say on, off or which categories", () => {
    expect(
      describeChanges(
        {
          changes: [
            {
              field: "holidays",
              from: { enabled: false, categories: [] },
              to: { enabled: true, categories: ["national", "optional"] },
            },
          ],
        },
        NOW
      )
    ).toEqual([
      {
        kind: "swap",
        label: "Feriados",
        from: "Desativados",
        to: "Feriados nacionais, Pontos facultativos",
      },
    ])
  })
})

describe("describeFacts", () => {
  test("a refused invitation shows the address the sentence left out", () => {
    expect(
      describeFacts(
        {
          action: "invitation.reject",
          target: { id: "i1", label: "ana@example.com" },
          details: { role: { key: "member", label: "Membro" } },
        },
        NOW
      )
    ).toEqual([
      { label: "E-mail", value: "ana@example.com" },
      { label: "Cargo", value: "Membro" },
    ])
  })

  test("the occurrence of a series edit", () => {
    const [fact] = describeFacts(
      {
        action: "event.update",
        target: null,
        details: {
          occurrence: {
            start: new Date(2026, 11, 7, 14).toISOString(),
            allDay: false,
          },
        },
      },
      NOW
    )
    expect(fact).toEqual({
      label: "Ocorrência",
      value: "seg., 7 de dez. · 14:00",
    })
  })
})

describe("worst-case data", () => {
  test("counts group thousands and pluralize", () => {
    expect(deletedCount(12345)).toBe("12.345 eventos")
    expect(deletedCount(1000000)).toBe("1.000.000 eventos")
    expect(deletedCount(-1)).toBeNull()
    expect(deletedCount(Number.NaN)).toBeNull()
    expect(
      describeMeta({ action: "event.update", details: { count: 12345 } }).count
    ).toBe("12.345")
  })

  test("a nameless actor or target still reads", () => {
    const blank = entry({
      actor: { id: "u9", name: "  ", image: null },
      target: { id: "e1", label: " " },
    })
    expect(describeAudit(blank, null)).toEqual({
      actor: "Alguém",
      verb: "excluiu o evento",
      target: null,
    })
    expect(describeParties(blank)).toEqual([
      { label: "Pessoa", value: "Não identificada" },
    ])
  })

  test("an unknown scope and a malformed change do not throw", () => {
    // A newer server's shape arrives as JSON, not as a typed literal.
    const details: AuditDetails = JSON.parse(
      JSON.stringify({
        scope: "someday",
        changes: [
          { field: "calendarAccess", from: "all", to: "restricted" },
          { field: "title", from: "A", to: "B" },
        ],
      })
    )
    expect(describeMeta({ action: "event.update", details }).scope).toBeNull()
    expect(describeChanges(details, NOW)).toEqual([
      { kind: "swap", label: "Título", from: "A", to: "B" },
    ])
  })

  test("an invitation e-mail is not repeated", () => {
    const facts = describeFacts(
      {
        action: "invitation.reject",
        target: { id: "i1", label: "ana@example.com" },
        details: { email: "ana@example.com" },
      },
      NOW
    )
    expect(facts.filter((fact) => fact.label === "E-mail")).toHaveLength(1)
  })
})
