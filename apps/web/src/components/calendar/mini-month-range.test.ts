import { describe, expect, test } from "bun:test"

import { addDays, startOfWeek } from "@/lib/calendar/dates"

import {
  announceRange,
  bandsFor,
  chipParts,
  dayFromElement,
  describeSpan,
  exceedsSlop,
  extendKeyboardRange,
  keyboardTarget,
  plainSelection,
  rangeKey,
  shortSpan,
  resolveSelection,
  type HitElement,
} from "./mini-month-range"

// Sunday 1 Nov 2026 starts the grid: six rows, Sunday first.
const gridStart = new Date(2026, 10, 1)
const days = Array.from({ length: 42 }, (_, index) => addDays(gridStart, index))
const at = (offset: number) => addDays(gridStart, offset)

describe("bandsFor", () => {
  test("no range, no band", () => {
    expect(bandsFor(days, undefined).every((band) => band === null)).toBe(true)
  })

  test("a band inside one row has one pair of rounded ends", () => {
    const bands = bandsFor(days, { start: at(2), end: at(5) })
    expect(bands[1]).toBeNull()
    expect(bands[2]).toEqual({ start: true, end: false })
    expect(bands[3]).toEqual({ start: false, end: false })
    expect(bands[4]).toEqual({ start: false, end: true })
    expect(bands[5]).toBeNull()
  })

  test("a band breaks at the week edges, so every row has its own ends", () => {
    const bands = bandsFor(days, { start: at(5), end: at(10) })
    expect(bands[5]).toEqual({ start: true, end: false })
    expect(bands[6]).toEqual({ start: false, end: true })
    expect(bands[7]).toEqual({ start: true, end: false })
    expect(bands[9]).toEqual({ start: false, end: true })
  })

  test("a single day is rounded on both sides", () => {
    const bands = bandsFor(days, { start: at(3), end: at(4) })
    expect(bands[3]).toEqual({ start: true, end: true })
  })

  test("a band running off the grid's last day still closes it", () => {
    const bands = bandsFor(days, { start: at(40), end: at(60) })
    expect(bands[41]).toEqual({ start: false, end: true })
  })
})

describe("rangeKey", () => {
  test("same range, same key; none is its own", () => {
    expect(rangeKey({ start: at(0), end: at(7) })).toBe(
      rangeKey({ start: at(0), end: at(7) })
    )
    expect(rangeKey({ start: at(0), end: at(7) })).not.toBe(
      rangeKey({ start: at(0), end: at(8) })
    )
    expect(rangeKey(undefined)).toBe("none")
  })
})

const inside = () => true
const outside = () => false

function cell(key: string | null): HitElement {
  const self: HitElement = {
    closest: (selector) => (selector === "[data-cell]" ? self : null),
    getAttribute: (name) => (name === "data-cell" ? key : null),
  }
  return self
}

describe("dayFromElement", () => {
  test("reads the day off the cell under the point", () => {
    expect(dayFromElement(cell("2026-11-09"), inside)).toEqual(
      new Date(2026, 10, 9)
    )
  })

  test("a point over nothing, or something that is not a cell, is null", () => {
    expect(dayFromElement(null, inside)).toBeNull()
    const stray: HitElement = {
      closest: () => null,
      getAttribute: () => null,
    }
    expect(dayFromElement(stray, inside)).toBeNull()
  })

  test("a cell of some other grid does not count", () => {
    expect(dayFromElement(cell("2026-11-09"), outside)).toBeNull()
  })

  test("a malformed key is null, not a bad date", () => {
    expect(dayFromElement(cell("nope"), inside)).toBeNull()
    expect(dayFromElement(cell(null), inside)).toBeNull()
  })
})

describe("exceedsSlop", () => {
  test("a finger within the slop is still a press", () => {
    expect(exceedsSlop(3, 4, 8)).toBe(false)
    expect(exceedsSlop(8, 0, 8)).toBe(false)
  })

  test("past it, in any direction, is a scroll", () => {
    expect(exceedsSlop(0, 9, 8)).toBe(true)
    expect(exceedsSlop(-6, -6, 8)).toBe(true)
  })
})

describe("keyboardTarget", () => {
  const day = new Date(2026, 10, 11) // a Wednesday

  test("arrows move by a day and a week, across month edges", () => {
    expect(keyboardTarget("ArrowRight", day)).toEqual(new Date(2026, 10, 12))
    expect(keyboardTarget("ArrowLeft", day)).toEqual(new Date(2026, 10, 10))
    expect(keyboardTarget("ArrowDown", day)).toEqual(new Date(2026, 10, 18))
    expect(keyboardTarget("ArrowUp", new Date(2026, 10, 2))).toEqual(
      new Date(2026, 9, 26)
    )
  })

  test("Home and End go to the ends of the week", () => {
    expect(keyboardTarget("Home", day)).toEqual(new Date(2026, 10, 8))
    expect(keyboardTarget("End", day)).toEqual(new Date(2026, 10, 14))
  })

  test("any other key is not a move", () => {
    expect(keyboardTarget("a", day)).toBeNull()
    expect(keyboardTarget("PageDown", day)).toBeNull()
  })
})

describe("extendKeyboardRange", () => {
  test("the first Shift+Arrow starts from the focused day", () => {
    const day = new Date(2026, 10, 9)
    expect(extendKeyboardRange(null, day, "ArrowRight")).toEqual({
      origin: day,
      current: new Date(2026, 10, 10),
    })
  })

  test("the next ones keep the origin and move the far end", () => {
    const origin = new Date(2026, 10, 9)
    const result = extendKeyboardRange(
      { origin },
      new Date(2026, 10, 10),
      "ArrowDown"
    )
    expect(result).toEqual({ origin, current: new Date(2026, 10, 17) })
  })

  test("shrinking back over the origin is allowed (one day again)", () => {
    const origin = new Date(2026, 10, 9)
    const result = extendKeyboardRange(
      { origin },
      new Date(2026, 10, 10),
      "ArrowLeft"
    )
    expect(result?.current).toEqual(origin)
  })

  test("a key that does not move extends nothing", () => {
    expect(extendKeyboardRange(null, new Date(2026, 10, 9), "x")).toBeNull()
  })
})

describe("resolveSelection", () => {
  test("one day", () => {
    const result = resolveSelection(at(10), at(10), false)
    expect(result.label).toBe("1 dia")
    expect(result.start).toEqual(at(10))
    expect(result.end).toEqual(at(11))
  })

  test("2-7 days that are not a Sunday-Saturday week are N dias", () => {
    const result = resolveSelection(at(9), at(13), false)
    expect(result.label).toBe("5 dias")
    expect(result.start).toEqual(at(9))
    expect(result.end).toEqual(at(14))
  })

  test("any order gives the same band", () => {
    expect(resolveSelection(at(13), at(9), false)).toEqual(
      resolveSelection(at(9), at(13), false)
    )
  })

  test("exactly Sunday to Saturday is one week", () => {
    const result = resolveSelection(at(7), at(13), false)
    expect(result.label).toBe("1 semana")
    expect(result.start).toEqual(at(7))
    expect(result.end).toEqual(at(14))
  })

  test("seven days from a Monday are 7 dias, not a week", () => {
    expect(resolveSelection(at(1), at(7), false).label).toBe("7 dias")
  })

  test("on a phone three days is the (three day) week, still named 3 dias", () => {
    const result = resolveSelection(at(9), at(11), true)
    expect(result.label).toBe("3 dias")
    expect(result.start).toEqual(at(9))
    expect(result.end).toEqual(at(12))
  })

  test("a phone's Sunday-Saturday is 7 dias, since the week is 3 days there", () => {
    expect(resolveSelection(at(7), at(13), true).label).toBe("7 dias")
  })

  test("more than seven days snap to whole weeks", () => {
    const result = resolveSelection(at(9), at(17), false)
    expect(result.label).toBe("2 semanas")
    expect(result.start).toEqual(at(7))
    expect(result.end).toEqual(at(21))
  })

  test("never more than six weeks, so the band stays on the grid", () => {
    const result = resolveSelection(at(1), at(41), false)
    expect(result.label).toBe("6 semanas")
    expect(result.start).toEqual(startOfWeek(at(1)))
    expect(result.end).toEqual(at(42))
  })
})

describe("plainSelection", () => {
  test("counts the days dragged over, in any order", () => {
    const result = plainSelection(at(12), at(9))
    expect(result.label).toBe("4 dias")
    expect(result.start).toEqual(at(9))
    expect(result.end).toEqual(at(13))
    expect(plainSelection(at(3), at(3)).label).toBe("1 dia")
  })
})

describe("describeSpan / announceRange", () => {
  test("one month: the month is said once", () => {
    expect(describeSpan(new Date(2026, 10, 9), new Date(2026, 10, 13))).toBe(
      "9 a 13 de novembro"
    )
  })

  test("two months", () => {
    expect(describeSpan(new Date(2026, 9, 29), new Date(2026, 10, 2))).toBe(
      "29 de outubro a 2 de novembro"
    )
  })

  test("two years say both", () => {
    expect(describeSpan(new Date(2026, 11, 30), new Date(2027, 0, 2))).toBe(
      "30 de dezembro de 2026 a 2 de janeiro de 2027"
    )
  })

  test("one day", () => {
    expect(describeSpan(new Date(2026, 2, 12), new Date(2026, 2, 12))).toBe(
      "12 de março"
    )
  })

  test("the announcement names the count first, and the band's end is exclusive", () => {
    expect(
      announceRange({
        label: "5 dias",
        start: new Date(2026, 10, 9),
        end: new Date(2026, 10, 14),
      })
    ).toBe("5 dias, 9 a 13 de novembro")
  })
})

describe("chipParts", () => {
  test("splits the number from the word", () => {
    expect(chipParts("5 dias")).toEqual({ count: "5", unit: "dias" })
    expect(chipParts("1 semana")).toEqual({ count: "1", unit: "semana" })
    expect(chipParts("x")).toEqual({ count: "x", unit: "" })
  })
})

describe("shortSpan", () => {
  test("one day, one month, two months, two years", () => {
    expect(shortSpan(new Date(2026, 11, 15), new Date(2026, 11, 15))).toBe(
      "15 dez"
    )
    expect(shortSpan(new Date(2026, 10, 9), new Date(2026, 10, 13))).toBe(
      "9 – 13 nov"
    )
    expect(shortSpan(new Date(2026, 10, 29), new Date(2026, 11, 19))).toBe(
      "29 nov – 19 dez"
    )
    expect(shortSpan(new Date(2026, 11, 30), new Date(2027, 0, 2))).toBe(
      "30 dez 2026 – 2 jan 2027"
    )
  })
})
