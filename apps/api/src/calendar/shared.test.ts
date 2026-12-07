import { describe, expect, test } from "bun:test"

import { minimumRepeatDays, outlastsRepeat } from "./shared"

const DAY = 24 * 60 * 60 * 1000

describe("minimumRepeatDays", () => {
  test("daily, monthly and yearly scale with the interval", () => {
    expect(minimumRepeatDays({ freq: "daily", interval: 3 })).toBe(3)
    expect(minimumRepeatDays({ freq: "monthly", interval: 1 })).toBe(28)
    expect(minimumRepeatDays({ freq: "monthly", interval: 2 })).toBe(56)
    expect(minimumRepeatDays({ freq: "yearly", interval: 2 })).toBe(730)
  })

  test("weekly without weekdays is a whole period", () => {
    expect(minimumRepeatDays({ freq: "weekly", interval: 1 })).toBe(7)
    expect(minimumRepeatDays({ freq: "weekly", interval: 2 })).toBe(14)
    expect(
      minimumRepeatDays({ freq: "weekly", interval: 2, byWeekday: [3] })
    ).toBe(14)
  })

  test("weekly on several weekdays uses the closest pair, wrapping", () => {
    expect(
      minimumRepeatDays({ freq: "weekly", interval: 1, byWeekday: [1, 3, 5] })
    ).toBe(2)
    // Sunday and Saturday are one day apart across the week boundary.
    expect(
      minimumRepeatDays({ freq: "weekly", interval: 1, byWeekday: [0, 6] })
    ).toBe(1)
    // Every other week the wrap is long, so the gap inside the week wins.
    expect(
      minimumRepeatDays({ freq: "weekly", interval: 2, byWeekday: [0, 6] })
    ).toBe(6)
    expect(
      minimumRepeatDays({ freq: "weekly", interval: 2, byWeekday: [1, 2] })
    ).toBe(1)
  })
})

describe("outlastsRepeat", () => {
  test("lasting exactly the gap is allowed, longer is not", () => {
    const daily = { freq: "daily", interval: 1 } as const
    expect(outlastsRepeat(daily, DAY)).toBe(false)
    expect(outlastsRepeat(daily, DAY + 1)).toBe(true)
    expect(outlastsRepeat({ ...daily, interval: 2 }, 2 * DAY)).toBe(false)
  })

  test("a year-long event only fits a yearly repeat", () => {
    expect(outlastsRepeat({ freq: "monthly", interval: 1 }, 366 * DAY)).toBe(
      true
    )
    expect(outlastsRepeat({ freq: "yearly", interval: 1 }, 365 * DAY)).toBe(
      false
    )
    expect(outlastsRepeat({ freq: "yearly", interval: 1 }, 366 * DAY)).toBe(
      true
    )
  })
})
