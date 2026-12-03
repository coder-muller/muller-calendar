import { describe, expect, test } from "bun:test"
import type { RecurrenceRule } from "api/calendar-recurrence"

import {
  defaultUntil,
  describeRule,
  followStart,
  matchPreset,
  monthlyChoices,
  recurrencePresets,
  unitLabel,
  withFrequency,
} from "./recurrence-copy"

const never = { kind: "never" } as const

// Thursday 2026-12-03: the 1st Thursday, nowhere near the month's end.
const THURSDAY = new Date(2026, 11, 3, 9)
// Saturday 2026-12-05: masculine weekday.
const SATURDAY = new Date(2026, 11, 5, 9)
// Friday 2026-12-25: the 4th Friday and also the last.
const LAST_AND_FOURTH = new Date(2026, 11, 25, 9)
// Wednesday 2026-12-30: the 5th Wednesday, so only "last".
const ONLY_LAST = new Date(2026, 11, 30, 9)

const presetLabels = (start: Date) =>
  recurrencePresets(start, false).map((preset) => preset.label)

describe("recurrencePresets", () => {
  test("offer the start's own weekday, day and date", () => {
    expect(presetLabels(THURSDAY)).toEqual([
      "Não se repete",
      "Todo dia",
      "Todos os dias úteis (seg. a sex.)",
      "Toda quinta",
      "Todo mês no dia 3",
      "Todo mês na primeira quinta",
      "Todo ano em 3 de dezembro",
    ])
  })

  test("agree in gender with the weekday", () => {
    expect(presetLabels(SATURDAY)).toContain("Todo sábado")
    expect(presetLabels(SATURDAY)).toContain("Todo mês no primeiro sábado")
  })

  test("offer both the 4th and the last when they coincide", () => {
    const monthly = presetLabels(LAST_AND_FOURTH).filter((label) =>
      label.startsWith("Todo mês na")
    )
    expect(monthly).toEqual([
      "Todo mês na 4ª sexta",
      "Todo mês na última sexta",
    ])
  })

  test("offer only the last for a fifth weekday", () => {
    const monthly = presetLabels(ONLY_LAST).filter((label) =>
      label.startsWith("Todo mês na")
    )
    expect(monthly).toEqual(["Todo mês na última quarta"])
  })

  test("never offer a last weekday mid-month", () => {
    expect(
      presetLabels(THURSDAY).some((label) => label.includes("última"))
    ).toBe(false)
  })

  test("write the first of the month with its ordinal mark", () => {
    expect(presetLabels(new Date(2027, 0, 1))).toContain(
      "Todo ano em 1º de janeiro"
    )
  })
})

describe("describeRule", () => {
  test("daily", () => {
    expect(
      describeRule({ freq: "daily", interval: 1, ends: never }, THURSDAY)
    ).toBe("Todo dia")
    expect(
      describeRule({ freq: "daily", interval: 3, ends: never }, THURSDAY)
    ).toBe("A cada 3 dias")
  })

  test("weekly with one day", () => {
    const rule: RecurrenceRule = {
      freq: "weekly",
      interval: 1,
      byWeekday: [3],
      ends: never,
    }
    expect(describeRule(rule, THURSDAY)).toBe("Toda quarta")
    expect(describeRule({ ...rule, byWeekday: [6] }, THURSDAY)).toBe(
      "Todo sábado"
    )
    expect(describeRule({ ...rule, interval: 2 }, THURSDAY)).toBe(
      "A cada 2 semanas na quarta"
    )
  })

  test("weekly falls back to the start's weekday", () => {
    expect(
      describeRule({ freq: "weekly", interval: 1, ends: never }, SATURDAY)
    ).toBe("Todo sábado")
  })

  test("weekly with several days", () => {
    expect(
      describeRule(
        { freq: "weekly", interval: 2, byWeekday: [1, 3], ends: never },
        THURSDAY
      )
    ).toBe("A cada 2 semanas às seg. e qua.")
    expect(
      describeRule(
        { freq: "weekly", interval: 1, byWeekday: [1, 3, 5], ends: never },
        THURSDAY
      )
    ).toBe("Toda semana às seg., qua. e sex.")
    expect(
      describeRule(
        { freq: "weekly", interval: 1, byWeekday: [0, 6], ends: never },
        THURSDAY
      )
    ).toBe("Toda semana aos dom. e sáb.")
    expect(
      describeRule(
        { freq: "weekly", interval: 1, byWeekday: [1, 6], ends: never },
        THURSDAY
      )
    ).toBe("Toda semana em seg. e sáb.")
  })

  test("weekly on business days and every day", () => {
    expect(
      describeRule(
        {
          freq: "weekly",
          interval: 1,
          byWeekday: [1, 2, 3, 4, 5],
          ends: never,
        },
        THURSDAY
      )
    ).toBe("Todos os dias úteis")
    expect(
      describeRule(
        {
          freq: "weekly",
          interval: 1,
          byWeekday: [0, 1, 2, 3, 4, 5, 6],
          ends: never,
        },
        THURSDAY
      )
    ).toBe("Todo dia")
  })

  test("monthly by day and by weekday", () => {
    const day: RecurrenceRule = {
      freq: "monthly",
      interval: 1,
      monthly: { kind: "day" },
      ends: never,
    }
    expect(describeRule(day, new Date(2026, 0, 31))).toBe("Todo mês no dia 31")
    expect(describeRule({ ...day, interval: 2 }, THURSDAY)).toBe(
      "A cada 2 meses no dia 3"
    )
    expect(
      describeRule(
        { ...day, monthly: { kind: "weekday", nth: -1 } },
        LAST_AND_FOURTH
      )
    ).toBe("Todo mês na última sexta")
    expect(
      describeRule({ ...day, monthly: { kind: "weekday", nth: 2 } }, SATURDAY)
    ).toBe("Todo mês no segundo sábado")
  })

  test("yearly", () => {
    const rule: RecurrenceRule = { freq: "yearly", interval: 1, ends: never }
    expect(describeRule(rule, new Date(2028, 1, 29))).toBe(
      "Todo ano em 29 de fev."
    )
    expect(describeRule({ ...rule, interval: 2 }, THURSDAY)).toBe(
      "A cada 2 anos em 3 de dez."
    )
  })

  test("endings", () => {
    const rule: RecurrenceRule = {
      freq: "weekly",
      interval: 2,
      byWeekday: [1, 3],
      ends: { kind: "until", date: "2026-12-31" },
    }
    expect(describeRule(rule, THURSDAY)).toBe(
      "A cada 2 semanas às seg. e qua., até 31 de dez. de 2026"
    )
    expect(
      describeRule({ ...rule, ends: { kind: "count", count: 10 } }, THURSDAY)
    ).toBe("A cada 2 semanas às seg. e qua., 10 vezes")
    expect(
      describeRule({ ...rule, ends: { kind: "count", count: 1 } }, THURSDAY)
    ).toBe("A cada 2 semanas às seg. e qua., 1 vez")
  })
})

describe("matchPreset", () => {
  test("null is not repeating", () => {
    expect(matchPreset(null, THURSDAY)?.key).toBe("none")
  })

  test("every preset matches its own rule", () => {
    for (const start of [THURSDAY, SATURDAY, LAST_AND_FOURTH, ONLY_LAST]) {
      for (const preset of recurrencePresets(start, false)) {
        expect(matchPreset(preset.rule, start)?.key).toBe(preset.key)
      }
    }
  })

  test("weekly without byWeekday is the start's weekday", () => {
    expect(
      matchPreset({ freq: "weekly", interval: 1, ends: never }, THURSDAY)?.key
    ).toBe("weekly")
  })

  test("monthly without monthly is by day", () => {
    expect(
      matchPreset({ freq: "monthly", interval: 1, ends: never }, THURSDAY)?.key
    ).toBe("monthly-day")
  })

  test("another interval, ending or day set is custom", () => {
    const weekly: RecurrenceRule = {
      freq: "weekly",
      interval: 1,
      byWeekday: [4],
      ends: never,
    }
    expect(matchPreset({ ...weekly, interval: 2 }, THURSDAY)).toBeNull()
    expect(
      matchPreset({ ...weekly, ends: { kind: "count", count: 5 } }, THURSDAY)
    ).toBeNull()
    expect(matchPreset({ ...weekly, byWeekday: [1, 4] }, THURSDAY)).toBeNull()
    expect(matchPreset({ ...weekly, byWeekday: [2] }, THURSDAY)).toBeNull()
  })

  test("an nth that is not the start's is custom", () => {
    expect(
      matchPreset(
        {
          freq: "monthly",
          interval: 1,
          monthly: { kind: "weekday", nth: 3 },
          ends: never,
        },
        THURSDAY
      )
    ).toBeNull()
    // "Last" from a mid-month start would not include the start itself.
    expect(
      matchPreset(
        {
          freq: "monthly",
          interval: 1,
          monthly: { kind: "weekday", nth: -1 },
          ends: never,
        },
        THURSDAY
      )
    ).toBeNull()
  })
})

describe("monthlyChoices", () => {
  test("day first, then the nth options of the start", () => {
    expect(monthlyChoices(THURSDAY).map((choice) => choice.label)).toEqual([
      "No dia 3",
      "Na primeira quinta",
    ])
    expect(
      monthlyChoices(LAST_AND_FOURTH).map((choice) => choice.label)
    ).toEqual(["No dia 25", "Na 4ª sexta", "Na última sexta"])
  })

  test("keep the nth a rule already uses", () => {
    const labels = monthlyChoices(THURSDAY, { kind: "weekday", nth: 3 }).map(
      (choice) => choice.label
    )
    expect(labels).toEqual([
      "No dia 3",
      "Na primeira quinta",
      "Na terceira quinta",
    ])
  })
})

describe("followStart", () => {
  const weekly: RecurrenceRule = {
    freq: "weekly",
    interval: 1,
    byWeekday: [4],
    ends: never,
  }

  test("moves a weekly rule that only had the old weekday", () => {
    // Thursday to Saturday.
    expect(followStart(weekly, THURSDAY, SATURDAY).byWeekday).toEqual([6])
  })

  test("leaves several weekdays or another weekday alone", () => {
    const several = {
      ...weekly,
      byWeekday: [1, 4] satisfies RecurrenceRule["byWeekday"],
    }
    expect(followStart(several, THURSDAY, SATURDAY)).toBe(several)
    const other = {
      ...weekly,
      byWeekday: [2] satisfies RecurrenceRule["byWeekday"],
    }
    expect(followStart(other, THURSDAY, SATURDAY)).toBe(other)
  })

  test("returns the same rule when the weekday did not change", () => {
    expect(followStart(weekly, THURSDAY, new Date(2026, 11, 10))).toBe(weekly)
  })

  const nthRule = (nth: 1 | 2 | 3 | 4 | -1): RecurrenceRule => ({
    freq: "monthly",
    interval: 1,
    monthly: { kind: "weekday", nth },
    ends: never,
  })

  test("a monthly nth follows the new start's nth", () => {
    // 1st Thursday (Dec 3) to the 2nd Thursday (Dec 10).
    expect(followStart(nthRule(1), THURSDAY, new Date(2026, 11, 10))).toEqual(
      nthRule(2)
    )
    // To the fifth Wednesday: only "last" exists.
    expect(followStart(nthRule(1), THURSDAY, ONLY_LAST)).toEqual(nthRule(-1))
  })

  test("a monthly last follows to the last, or to the new nth", () => {
    expect(followStart(nthRule(-1), ONLY_LAST, LAST_AND_FOURTH)).toEqual(
      nthRule(-1)
    )
    expect(followStart(nthRule(-1), ONLY_LAST, THURSDAY)).toEqual(nthRule(1))
  })

  test("an nth the start never had is left alone", () => {
    const rule = nthRule(3)
    expect(followStart(rule, THURSDAY, SATURDAY)).toBe(rule)
  })

  test("by-day, daily and yearly rules need nothing", () => {
    const monthly: RecurrenceRule = {
      freq: "monthly",
      interval: 1,
      monthly: { kind: "day" },
      ends: never,
    }
    expect(followStart(monthly, THURSDAY, SATURDAY)).toBe(monthly)
  })
})

describe("helpers", () => {
  test("unitLabel pluralizes", () => {
    expect(unitLabel("monthly", 1)).toBe("mês")
    expect(unitLabel("monthly", 2)).toBe("meses")
    expect(unitLabel("daily", 5)).toBe("dias")
  })

  test("withFrequency resets what belongs to one unit", () => {
    const rule: RecurrenceRule = {
      freq: "weekly",
      interval: 3,
      byWeekday: [1, 3],
      ends: { kind: "count", count: 4 },
    }
    expect(withFrequency(rule, "monthly", THURSDAY)).toEqual({
      freq: "monthly",
      interval: 3,
      monthly: { kind: "day" },
      ends: { kind: "count", count: 4 },
    })
    expect(withFrequency(rule, "weekly", SATURDAY).byWeekday).toEqual([6])
    expect(withFrequency(rule, "daily", THURSDAY)).toEqual({
      freq: "daily",
      interval: 3,
      ends: { kind: "count", count: 4 },
    })
  })

  test("defaultUntil lands after the start", () => {
    expect(defaultUntil("daily", THURSDAY)).toBe("2027-01-03")
    expect(defaultUntil("weekly", THURSDAY)).toBe("2027-03-03")
    expect(defaultUntil("yearly", THURSDAY)).toBe("2029-12-03")
  })
})

describe("followStart and the end date", () => {
  const rule: RecurrenceRule = {
    freq: "daily",
    interval: 1,
    ends: { kind: "until", date: "2026-12-10" },
  }

  test("keeps an end date the new start has not passed", () => {
    const next = followStart(
      rule,
      new Date(2026, 11, 3, 9),
      new Date(2026, 11, 5, 9)
    )
    expect(next).toBe(rule)
  })

  test("moves an end date the new start passed, keeping the span", () => {
    const next = followStart(
      rule,
      new Date(2026, 11, 3, 9),
      new Date(2026, 11, 20, 9)
    )
    expect(next.ends).toEqual({ kind: "until", date: "2026-12-27" })
  })
})
