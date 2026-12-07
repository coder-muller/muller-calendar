import { describe, expect, test } from "bun:test"

import {
  countBefore,
  dayBefore,
  expandSeries,
  isOccurrence,
  isValidTimeZone,
  offsetAt,
  offsetAtExact,
  wallClockToInstant,
  recurrenceRuleSchema,
  sameRule,
  seriesEndsAt,
  type RecurrenceRule,
  type SeriesInput,
} from "./recurrence"

const HOUR = 60 * 60 * 1000

function timed(
  rule: Partial<RecurrenceRule> & Pick<RecurrenceRule, "freq">,
  start: string,
  options: { hours?: number; timeZone?: string } = {}
): SeriesInput {
  const startDate = new Date(start)
  return {
    rule: { interval: 1, ends: { kind: "never" }, ...rule },
    start: startDate,
    end: new Date(startDate.getTime() + (options.hours ?? 1) * HOUR),
    allDay: false,
    timeZone: options.timeZone ?? "UTC",
  }
}

function allDay(
  rule: Partial<RecurrenceRule> & Pick<RecurrenceRule, "freq">,
  firstDay: string,
  days = 1,
  timeZone: string | null = null
): SeriesInput {
  const start = new Date(`${firstDay}T00:00:00Z`)
  return {
    rule: { interval: 1, ends: { kind: "never" }, ...rule },
    start,
    end: new Date(start.getTime() + days * 24 * HOUR),
    allDay: true,
    timeZone,
  }
}

function window(from: string, to: string) {
  return { from: new Date(from), to: new Date(to) }
}

/** Original starts of the occurrences, as ISO strings. */
function starts(
  series: SeriesInput,
  from: string,
  to: string,
  options?: Parameters<typeof expandSeries>[2]
) {
  return expandSeries(series, window(from, to), options).map((occurrence) =>
    occurrence.start.toISOString()
  )
}

const FAR_PAST = "2000-01-01T00:00:00Z"
const FAR_FUTURE = "2100-01-01T00:00:00Z"

describe("daily", () => {
  test("repeats every day, the first occurrence being the start", () => {
    const series = timed({ freq: "daily" }, "2026-01-01T10:00:00Z")
    expect(
      starts(series, "2026-01-01T00:00:00Z", "2026-01-04T00:00:00Z")
    ).toEqual([
      "2026-01-01T10:00:00.000Z",
      "2026-01-02T10:00:00.000Z",
      "2026-01-03T10:00:00.000Z",
    ])
  })

  test("honours the interval", () => {
    const series = timed({ freq: "daily", interval: 3 }, "2026-01-01T10:00:00Z")
    expect(
      starts(series, "2026-01-01T00:00:00Z", "2026-01-12T00:00:00Z")
    ).toEqual([
      "2026-01-01T10:00:00.000Z",
      "2026-01-04T10:00:00.000Z",
      "2026-01-07T10:00:00.000Z",
      "2026-01-10T10:00:00.000Z",
    ])
  })

  test("each occurrence lasts as long as the first", () => {
    const series = timed({ freq: "daily" }, "2026-01-01T10:00:00Z", {
      hours: 5,
    })
    const [first, second] = expandSeries(
      series,
      window("2026-01-01T00:00:00Z", "2026-01-03T00:00:00Z")
    )
    expect(second.end.getTime() - second.start.getTime()).toBe(5 * HOUR)
    expect(second.occurrence.getTime()).toBe(second.start.getTime())
    expect([first.index, second.index]).toEqual([0, 1])
  })

  test("nothing before the start", () => {
    const series = timed({ freq: "daily" }, "2026-01-10T10:00:00Z")
    expect(
      starts(series, "2026-01-01T00:00:00Z", "2026-01-10T00:00:00Z")
    ).toEqual([])
  })
})

describe("weekly", () => {
  // 2026-03-04 is a Wednesday.
  test("defaults to the weekday of the start", () => {
    const series = timed({ freq: "weekly" }, "2026-03-04T09:00:00Z")
    expect(
      starts(series, "2026-03-01T00:00:00Z", "2026-03-20T00:00:00Z")
    ).toEqual([
      "2026-03-04T09:00:00.000Z",
      "2026-03-11T09:00:00.000Z",
      "2026-03-18T09:00:00.000Z",
    ])
  })

  test("several weekdays; week 0 only counts days from the start on", () => {
    const series = timed(
      { freq: "weekly", byWeekday: [1, 3, 5] },
      "2026-03-04T09:00:00Z"
    )
    // Monday the 2nd is in week 0 but before the start.
    expect(
      starts(series, "2026-03-01T00:00:00Z", "2026-03-15T00:00:00Z")
    ).toEqual([
      "2026-03-04T09:00:00.000Z",
      "2026-03-06T09:00:00.000Z",
      "2026-03-09T09:00:00.000Z",
      "2026-03-11T09:00:00.000Z",
      "2026-03-13T09:00:00.000Z",
    ])
  })

  test("interval 2 skips whole weeks, counting from the week of the start", () => {
    const series = timed(
      { freq: "weekly", interval: 2, byWeekday: [1, 3] },
      "2026-03-04T09:00:00Z"
    )
    expect(
      starts(series, "2026-03-01T00:00:00Z", "2026-04-05T00:00:00Z")
    ).toEqual([
      "2026-03-04T09:00:00.000Z",
      "2026-03-16T09:00:00.000Z",
      "2026-03-18T09:00:00.000Z",
      "2026-03-30T09:00:00.000Z",
      "2026-04-01T09:00:00.000Z",
    ])
  })

  test("the start is the first occurrence even off the chosen weekdays", () => {
    const series = timed(
      { freq: "weekly", byWeekday: [5] },
      "2026-03-04T09:00:00Z"
    )
    expect(
      starts(series, "2026-03-01T00:00:00Z", "2026-03-15T00:00:00Z")
    ).toEqual([
      "2026-03-04T09:00:00.000Z",
      "2026-03-06T09:00:00.000Z",
      "2026-03-13T09:00:00.000Z",
    ])
  })

  test("weeks start on Sunday", () => {
    // Sunday 2026-03-08 and Saturday 2026-03-14 share a week; interval 2.
    const series = timed(
      { freq: "weekly", interval: 2, byWeekday: [0, 6] },
      "2026-03-08T09:00:00Z"
    )
    expect(
      starts(series, "2026-03-01T00:00:00Z", "2026-04-01T00:00:00Z")
    ).toEqual([
      "2026-03-08T09:00:00.000Z",
      "2026-03-14T09:00:00.000Z",
      "2026-03-22T09:00:00.000Z",
      "2026-03-28T09:00:00.000Z",
    ])
  })
})

describe("monthly", () => {
  test("by day skips months without that day", () => {
    const series = timed(
      { freq: "monthly", monthly: { kind: "day" } },
      "2026-01-31T09:00:00Z"
    )
    expect(
      starts(series, "2026-01-01T00:00:00Z", "2027-01-01T00:00:00Z")
    ).toEqual([
      "2026-01-31T09:00:00.000Z",
      "2026-03-31T09:00:00.000Z",
      "2026-05-31T09:00:00.000Z",
      "2026-07-31T09:00:00.000Z",
      "2026-08-31T09:00:00.000Z",
      "2026-10-31T09:00:00.000Z",
      "2026-12-31T09:00:00.000Z",
    ])
  })

  test("a missing monthly option means by day", () => {
    const series = timed(
      { freq: "monthly", interval: 2 },
      "2026-01-15T09:00:00Z"
    )
    expect(
      starts(series, "2026-01-01T00:00:00Z", "2026-08-01T00:00:00Z")
    ).toEqual([
      "2026-01-15T09:00:00.000Z",
      "2026-03-15T09:00:00.000Z",
      "2026-05-15T09:00:00.000Z",
      "2026-07-15T09:00:00.000Z",
    ])
  })

  test("nth weekday of the month", () => {
    // 2026-03-04 is the first Wednesday of March.
    const series = timed(
      { freq: "monthly", monthly: { kind: "weekday", nth: 1 } },
      "2026-03-04T09:00:00Z"
    )
    expect(
      starts(series, "2026-03-01T00:00:00Z", "2026-07-01T00:00:00Z")
    ).toEqual([
      "2026-03-04T09:00:00.000Z",
      "2026-04-01T09:00:00.000Z",
      "2026-05-06T09:00:00.000Z",
      "2026-06-03T09:00:00.000Z",
    ])
  })

  test("last weekday of the month", () => {
    // 2026-03-25 is the last Wednesday of March.
    const series = timed(
      { freq: "monthly", monthly: { kind: "weekday", nth: -1 } },
      "2026-03-25T09:00:00Z"
    )
    expect(
      starts(series, "2026-03-01T00:00:00Z", "2026-06-30T00:00:00Z")
    ).toEqual([
      "2026-03-25T09:00:00.000Z",
      "2026-04-29T09:00:00.000Z",
      "2026-05-27T09:00:00.000Z",
      "2026-06-24T09:00:00.000Z",
    ])
  })

  test("the 4th weekday exists in every month", () => {
    const series = timed(
      { freq: "monthly", monthly: { kind: "weekday", nth: 4 } },
      "2026-02-26T09:00:00Z" // 4th Thursday of February
    )
    expect(
      starts(series, "2026-02-01T00:00:00Z", "2026-05-01T00:00:00Z")
    ).toEqual([
      "2026-02-26T09:00:00.000Z",
      "2026-03-26T09:00:00.000Z",
      "2026-04-23T09:00:00.000Z",
    ])
  })

  test("an nth weekday start off its own pattern is still the first occurrence", () => {
    // Wednesday the 25th is the last, not the first, Wednesday.
    const series = timed(
      { freq: "monthly", monthly: { kind: "weekday", nth: 1 } },
      "2026-03-25T09:00:00Z"
    )
    expect(
      starts(series, "2026-03-01T00:00:00Z", "2026-05-01T00:00:00Z")
    ).toEqual(["2026-03-25T09:00:00.000Z", "2026-04-01T09:00:00.000Z"])
  })
})

describe("yearly", () => {
  test("Feb 29 only lands on leap years", () => {
    const series = timed({ freq: "yearly" }, "2024-02-29T09:00:00Z")
    expect(
      starts(series, "2024-01-01T00:00:00Z", "2034-01-01T00:00:00Z")
    ).toEqual([
      "2024-02-29T09:00:00.000Z",
      "2028-02-29T09:00:00.000Z",
      "2032-02-29T09:00:00.000Z",
    ])
  })

  test("interval 2 on a regular day", () => {
    const series = timed(
      { freq: "yearly", interval: 2 },
      "2026-12-03T09:00:00Z"
    )
    expect(
      starts(series, "2026-01-01T00:00:00Z", "2031-01-01T00:00:00Z")
    ).toEqual([
      "2026-12-03T09:00:00.000Z",
      "2028-12-03T09:00:00.000Z",
      "2030-12-03T09:00:00.000Z",
    ])
  })
})

describe("ends", () => {
  test("until is inclusive of that local day", () => {
    const series = timed(
      { freq: "daily", ends: { kind: "until", date: "2026-01-03" } },
      "2026-01-01T23:59:00Z"
    )
    expect(starts(series, FAR_PAST, FAR_FUTURE)).toEqual([
      "2026-01-01T23:59:00.000Z",
      "2026-01-02T23:59:00.000Z",
      "2026-01-03T23:59:00.000Z",
    ])
  })

  test("until compares the local day, not the UTC day", () => {
    // 23:00 in New York on Jan 3 is already Jan 4 in UTC.
    const series = timed(
      { freq: "daily", ends: { kind: "until", date: "2026-01-03" } },
      "2026-01-02T04:00:00Z", // Jan 1, 23:00 EST
      { timeZone: "America/New_York" }
    )
    expect(starts(series, FAR_PAST, FAR_FUTURE)).toEqual([
      "2026-01-02T04:00:00.000Z",
      "2026-01-03T04:00:00.000Z",
      "2026-01-04T04:00:00.000Z",
    ])
  })

  test("an until before the start leaves just the first occurrence", () => {
    const series = timed(
      { freq: "daily", ends: { kind: "until", date: "2025-12-01" } },
      "2026-01-01T10:00:00Z"
    )
    expect(starts(series, FAR_PAST, FAR_FUTURE)).toEqual([
      "2026-01-01T10:00:00.000Z",
    ])
  })

  test("count includes the first occurrence", () => {
    const series = timed(
      { freq: "weekly", byWeekday: [1, 3], ends: { kind: "count", count: 4 } },
      "2026-03-04T09:00:00Z"
    )
    expect(starts(series, FAR_PAST, FAR_FUTURE)).toEqual([
      "2026-03-04T09:00:00.000Z",
      "2026-03-09T09:00:00.000Z",
      "2026-03-11T09:00:00.000Z",
      "2026-03-16T09:00:00.000Z",
    ])
  })

  test("count of 1 is only the start", () => {
    const series = timed(
      { freq: "daily", ends: { kind: "count", count: 1 } },
      "2026-03-04T09:00:00Z"
    )
    expect(starts(series, FAR_PAST, FAR_FUTURE)).toEqual([
      "2026-03-04T09:00:00.000Z",
    ])
  })

  test("count stays exact for a window far past the series", () => {
    const series = timed(
      { freq: "daily", ends: { kind: "count", count: 3 } },
      "2026-01-01T09:00:00Z"
    )
    expect(
      starts(series, "2026-01-02T00:00:00Z", "2027-01-01T00:00:00Z")
    ).toEqual(["2026-01-02T09:00:00.000Z", "2026-01-03T09:00:00.000Z"])
    expect(
      starts(series, "2030-01-01T00:00:00Z", "2031-01-01T00:00:00Z")
    ).toEqual([])
  })
})

describe("exclude and limit", () => {
  const series = timed(
    { freq: "daily", ends: { kind: "count", count: 4 } },
    "2026-01-01T10:00:00Z"
  )

  test("excluded originals are skipped without shifting the count", () => {
    const exclude = new Set([Date.parse("2026-01-02T10:00:00Z")])
    expect(starts(series, FAR_PAST, FAR_FUTURE, { exclude })).toEqual([
      "2026-01-01T10:00:00.000Z",
      "2026-01-03T10:00:00.000Z",
      "2026-01-04T10:00:00.000Z",
    ])
  })

  test("an excluded occurrence keeps its index on the others", () => {
    const exclude = new Set([Date.parse("2026-01-01T10:00:00Z")])
    const result = expandSeries(series, window(FAR_PAST, FAR_FUTURE), {
      exclude,
    })
    expect(result.map((occurrence) => occurrence.index)).toEqual([1, 2, 3])
  })

  test("limit caps the result, earliest first", () => {
    expect(starts(series, FAR_PAST, FAR_FUTURE, { limit: 2 })).toEqual([
      "2026-01-01T10:00:00.000Z",
      "2026-01-02T10:00:00.000Z",
    ])
    expect(starts(series, FAR_PAST, FAR_FUTURE, { limit: 0 })).toEqual([])
  })

  test("the default limit is 2000", () => {
    const endless = timed({ freq: "daily" }, "2026-01-01T10:00:00Z")
    expect(expandSeries(endless, window(FAR_PAST, FAR_FUTURE))).toHaveLength(
      2000
    )
  })

  test("an empty or inverted window has nothing", () => {
    const endless = timed({ freq: "daily" }, "2026-01-01T10:00:00Z")
    expect(
      starts(endless, "2026-02-01T00:00:00Z", "2026-02-01T00:00:00Z")
    ).toEqual([])
    expect(
      starts(endless, "2026-03-01T00:00:00Z", "2026-02-01T00:00:00Z")
    ).toEqual([])
  })
})

describe("window overlap", () => {
  // Daily 22:00 to 02:00 the next day.
  const series = timed({ freq: "daily" }, "2026-01-01T22:00:00Z", { hours: 4 })

  test("includes an occurrence that starts before the window and ends inside it", () => {
    expect(
      starts(series, "2026-01-02T01:00:00Z", "2026-01-02T12:00:00Z")
    ).toEqual(["2026-01-01T22:00:00.000Z"])
  })

  test("the end of an occurrence is exclusive", () => {
    expect(
      starts(series, "2026-01-02T02:00:00Z", "2026-01-02T12:00:00Z")
    ).toEqual([])
  })

  test("the end of the window is exclusive", () => {
    expect(
      starts(series, "2026-01-01T00:00:00Z", "2026-01-01T22:00:00Z")
    ).toEqual([])
    expect(
      starts(series, "2026-01-01T00:00:00Z", "2026-01-01T22:00:01Z")
    ).toEqual(["2026-01-01T22:00:00.000Z"])
  })

  test("includes a multi-day occurrence that covers the whole window", () => {
    const week = timed({ freq: "weekly" }, "2026-03-02T00:00:00Z", {
      hours: 24 * 5,
    })
    expect(
      starts(week, "2026-03-04T00:00:00Z", "2026-03-05T00:00:00Z")
    ).toEqual(["2026-03-02T00:00:00.000Z"])
    // The previous occurrence is long over by the time of the next window.
    expect(
      starts(week, "2026-03-09T12:00:00Z", "2026-03-09T13:00:00Z")
    ).toEqual(["2026-03-09T00:00:00.000Z"])
  })
})

describe("daylight saving time", () => {
  test("New York spring forward keeps the 09:00 wall clock", () => {
    // Clocks jump on 2026-03-08.
    const series = timed({ freq: "daily" }, "2026-03-07T14:00:00Z", {
      timeZone: "America/New_York",
    })
    expect(
      starts(series, "2026-03-07T00:00:00Z", "2026-03-10T00:00:00Z")
    ).toEqual([
      "2026-03-07T14:00:00.000Z", // 09:00 EST
      "2026-03-08T13:00:00.000Z", // 09:00 EDT
      "2026-03-09T13:00:00.000Z",
    ])
  })

  test("New York gap: 02:30 does not exist on the day, so it moves forward", () => {
    const series = timed({ freq: "daily" }, "2026-03-07T07:30:00Z", {
      timeZone: "America/New_York",
    })
    expect(
      starts(series, "2026-03-07T00:00:00Z", "2026-03-10T00:00:00Z")
    ).toEqual([
      "2026-03-07T07:30:00.000Z", // 02:30 EST
      "2026-03-08T07:30:00.000Z", // 03:30 EDT
      "2026-03-09T06:30:00.000Z", // 02:30 EDT
    ])
  })

  test("New York fall back keeps the 09:00 wall clock", () => {
    // Clocks fall back on 2026-11-01.
    const series = timed({ freq: "daily" }, "2026-10-31T13:00:00Z", {
      timeZone: "America/New_York",
    })
    expect(
      starts(series, "2026-10-31T00:00:00Z", "2026-11-03T00:00:00Z")
    ).toEqual([
      "2026-10-31T13:00:00.000Z", // 09:00 EDT
      "2026-11-01T14:00:00.000Z", // 09:00 EST
      "2026-11-02T14:00:00.000Z",
    ])
  })

  test("New York overlap: 01:30 happens twice, the earlier offset wins", () => {
    const series = timed({ freq: "daily" }, "2026-10-31T05:30:00Z", {
      timeZone: "America/New_York",
    })
    expect(
      starts(series, "2026-10-31T00:00:00Z", "2026-11-03T00:00:00Z")
    ).toEqual([
      "2026-10-31T05:30:00.000Z", // 01:30 EDT
      "2026-11-01T05:30:00.000Z", // 01:30 EDT, the first of the two
      "2026-11-02T06:30:00.000Z", // 01:30 EST
    ])
  })

  test("Berlin spring forward and gap", () => {
    // Clocks jump on 2026-03-29, 02:00 to 03:00.
    const nine = timed({ freq: "daily" }, "2026-03-28T08:00:00Z", {
      timeZone: "Europe/Berlin",
    })
    expect(
      starts(nine, "2026-03-28T00:00:00Z", "2026-03-31T00:00:00Z")
    ).toEqual([
      "2026-03-28T08:00:00.000Z", // 09:00 CET
      "2026-03-29T07:00:00.000Z", // 09:00 CEST
      "2026-03-30T07:00:00.000Z",
    ])
    const gap = timed({ freq: "daily" }, "2026-03-28T01:30:00Z", {
      timeZone: "Europe/Berlin",
    })
    expect(starts(gap, "2026-03-28T00:00:00Z", "2026-03-31T00:00:00Z")).toEqual(
      [
        "2026-03-28T01:30:00.000Z", // 02:30 CET
        "2026-03-29T01:30:00.000Z", // 03:30 CEST
        "2026-03-30T00:30:00.000Z", // 02:30 CEST
      ]
    )
  })

  test("Berlin fall back and overlap", () => {
    // Clocks fall back on 2026-10-25, 03:00 to 02:00.
    const nine = timed({ freq: "daily" }, "2026-10-24T07:00:00Z", {
      timeZone: "Europe/Berlin",
    })
    expect(
      starts(nine, "2026-10-24T00:00:00Z", "2026-10-27T00:00:00Z")
    ).toEqual([
      "2026-10-24T07:00:00.000Z", // 09:00 CEST
      "2026-10-25T08:00:00.000Z", // 09:00 CET
      "2026-10-26T08:00:00.000Z",
    ])
    const overlap = timed({ freq: "daily" }, "2026-10-24T00:30:00Z", {
      timeZone: "Europe/Berlin",
    })
    expect(
      starts(overlap, "2026-10-24T00:00:00Z", "2026-10-27T00:00:00Z")
    ).toEqual([
      "2026-10-24T00:30:00.000Z", // 02:30 CEST
      "2026-10-25T00:30:00.000Z", // 02:30 CEST, the first of the two
      "2026-10-26T01:30:00.000Z", // 02:30 CET
    ])
  })

  test("every occurrence lasts exactly the duration across a transition", () => {
    const series = timed({ freq: "daily" }, "2026-03-07T14:00:00Z", {
      timeZone: "America/New_York",
      hours: 3,
    })
    for (const occurrence of expandSeries(
      series,
      window("2026-03-07T00:00:00Z", "2026-03-12T00:00:00Z")
    )) {
      expect(occurrence.end.getTime() - occurrence.start.getTime()).toBe(
        3 * HOUR
      )
    }
  })

  test("a weekly series crosses the transition on the same wall clock", () => {
    const series = timed({ freq: "weekly" }, "2026-03-04T14:00:00Z", {
      timeZone: "America/New_York",
    })
    expect(
      starts(series, "2026-03-01T00:00:00Z", "2026-03-20T00:00:00Z")
    ).toEqual([
      "2026-03-04T14:00:00.000Z", // 09:00 EST
      "2026-03-11T13:00:00.000Z", // 09:00 EDT
      "2026-03-18T13:00:00.000Z",
    ])
  })

  test("a late evening start keeps its local day across the zone offset", () => {
    // 22:00 in New York is already the next day in UTC; weekdays are local.
    const series = timed(
      { freq: "weekly", byWeekday: [1] },
      "2026-03-02T03:00:00Z", // Sunday 2026-03-01, 22:00 EST
      { timeZone: "America/New_York" }
    )
    expect(
      starts(series, "2026-03-01T00:00:00Z", "2026-03-20T00:00:00Z")
    ).toEqual([
      "2026-03-02T03:00:00.000Z", // Sunday 22:00 EST (the start)
      "2026-03-03T03:00:00.000Z", // Monday 22:00 EST
      "2026-03-10T02:00:00.000Z", // Monday 22:00 EDT
      "2026-03-17T02:00:00.000Z",
    ])
  })
})

describe("all-day", () => {
  test("floating dates ignore daylight saving time and the zone", () => {
    const series = allDay(
      { freq: "daily" },
      "2026-03-07",
      1,
      "America/New_York"
    )
    expect(
      starts(series, "2026-03-07T00:00:00Z", "2026-03-11T00:00:00Z")
    ).toEqual([
      "2026-03-07T00:00:00.000Z",
      "2026-03-08T00:00:00.000Z",
      "2026-03-09T00:00:00.000Z",
      "2026-03-10T00:00:00.000Z",
    ])
  })

  test("works without a zone and keeps multi-day lengths", () => {
    const series = allDay({ freq: "weekly" }, "2026-03-02", 3)
    const result = expandSeries(
      series,
      window("2026-03-01T00:00:00Z", "2026-03-20T00:00:00Z")
    )
    expect(result.map((occurrence) => occurrence.start.toISOString())).toEqual([
      "2026-03-02T00:00:00.000Z",
      "2026-03-09T00:00:00.000Z",
      "2026-03-16T00:00:00.000Z",
    ])
    expect(result[1].end.toISOString()).toBe("2026-03-12T00:00:00.000Z")
  })

  test("monthly and yearly work on UTC days", () => {
    const monthly = allDay({ freq: "monthly" }, "2026-01-31")
    expect(
      starts(monthly, "2026-01-01T00:00:00Z", "2026-05-01T00:00:00Z")
    ).toEqual(["2026-01-31T00:00:00.000Z", "2026-03-31T00:00:00.000Z"])
    const yearly = allDay({ freq: "yearly" }, "2024-02-29")
    expect(
      starts(yearly, "2024-01-01T00:00:00Z", "2029-01-01T00:00:00Z")
    ).toEqual(["2024-02-29T00:00:00.000Z", "2028-02-29T00:00:00.000Z"])
  })

  test("until is the UTC day", () => {
    const series = allDay(
      { freq: "daily", ends: { kind: "until", date: "2026-03-09" } },
      "2026-03-07"
    )
    expect(starts(series, FAR_PAST, FAR_FUTURE)).toEqual([
      "2026-03-07T00:00:00.000Z",
      "2026-03-08T00:00:00.000Z",
      "2026-03-09T00:00:00.000Z",
    ])
  })

  test("a timed series without a zone is a programming error", () => {
    const series = {
      ...timed({ freq: "daily" }, "2026-01-01T10:00:00Z"),
      timeZone: null,
    }
    expect(() => expandSeries(series, window(FAR_PAST, FAR_FUTURE))).toThrow()
  })
})

describe("seriesEndsAt", () => {
  test("is null for a series that never ends", () => {
    expect(
      seriesEndsAt(timed({ freq: "daily" }, "2026-01-01T10:00:00Z"))
    ).toBeNull()
  })

  test("count: when the last occurrence ends", () => {
    const series = timed(
      { freq: "weekly", ends: { kind: "count", count: 3 } },
      "2026-03-04T09:00:00Z",
      { hours: 2 }
    )
    expect(seriesEndsAt(series)?.toISOString()).toBe("2026-03-18T11:00:00.000Z")
  })

  test("until: the last occurrence on or before that day", () => {
    const series = timed(
      { freq: "weekly", ends: { kind: "until", date: "2026-03-17" } },
      "2026-03-04T09:00:00Z"
    )
    expect(seriesEndsAt(series)?.toISOString()).toBe("2026-03-11T10:00:00.000Z")
    const exact = timed(
      { freq: "weekly", ends: { kind: "until", date: "2026-03-18" } },
      "2026-03-04T09:00:00Z"
    )
    expect(seriesEndsAt(exact)?.toISOString()).toBe("2026-03-18T10:00:00.000Z")
  })

  test("until before the first occurrence is the first occurrence", () => {
    const series = timed(
      { freq: "daily", ends: { kind: "until", date: "2020-01-01" } },
      "2026-03-04T09:00:00Z"
    )
    expect(seriesEndsAt(series)?.toISOString()).toBe("2026-03-04T10:00:00.000Z")
  })

  test("until on a sparse rule looks back past empty periods", () => {
    // Feb 29 only exists in leap years: nothing in 2025, 2026, 2027.
    const series = timed(
      { freq: "yearly", ends: { kind: "until", date: "2027-12-31" } },
      "2024-02-29T09:00:00Z"
    )
    expect(seriesEndsAt(series)?.toISOString()).toBe("2024-02-29T10:00:00.000Z")
  })

  test("matches the last expanded occurrence for an until rule far away", () => {
    const series = timed(
      { freq: "daily", ends: { kind: "until", date: "2060-06-15" } },
      "2026-01-01T09:00:00Z",
      { timeZone: "Europe/Berlin" }
    )
    const all = expandSeries(series, window(FAR_PAST, FAR_FUTURE), {
      limit: 100_000,
    })
    expect(seriesEndsAt(series)?.getTime()).toBe(
      all[all.length - 1].end.getTime()
    )
  })

  test("all-day series end at the exclusive UTC midnight", () => {
    const series = allDay(
      { freq: "daily", ends: { kind: "count", count: 3 } },
      "2026-03-07"
    )
    expect(seriesEndsAt(series)?.toISOString()).toBe("2026-03-10T00:00:00.000Z")
  })
})

describe("isOccurrence", () => {
  const series = timed(
    { freq: "weekly", byWeekday: [1, 3] },
    "2026-03-04T14:00:00Z",
    { timeZone: "America/New_York" }
  )

  test("accepts generated occurrences and the start", () => {
    expect(isOccurrence(series, new Date("2026-03-04T14:00:00Z"))).toBe(true)
    // Monday 2026-03-09, 09:00 EDT.
    expect(isOccurrence(series, new Date("2026-03-09T13:00:00Z"))).toBe(true)
  })

  test("rejects other days, other times and times before the start", () => {
    expect(isOccurrence(series, new Date("2026-03-10T13:00:00Z"))).toBe(false)
    expect(isOccurrence(series, new Date("2026-03-09T12:00:00Z"))).toBe(false)
    expect(isOccurrence(series, new Date("2026-03-02T14:00:00Z"))).toBe(false)
    expect(isOccurrence(series, new Date("nope"))).toBe(false)
  })

  test("respects the end of the rule", () => {
    const counted = timed(
      { freq: "daily", ends: { kind: "count", count: 2 } },
      "2026-03-04T09:00:00Z"
    )
    expect(isOccurrence(counted, new Date("2026-03-05T09:00:00Z"))).toBe(true)
    expect(isOccurrence(counted, new Date("2026-03-06T09:00:00Z"))).toBe(false)
  })

  test("a gap-shifted occurrence is identified by its shifted instant", () => {
    const gap = timed({ freq: "daily" }, "2026-03-07T07:30:00Z", {
      timeZone: "America/New_York",
    })
    expect(isOccurrence(gap, new Date("2026-03-08T07:30:00Z"))).toBe(true)
    expect(isOccurrence(gap, new Date("2026-03-08T06:30:00Z"))).toBe(false)
  })

  test("works far from the start", () => {
    const endless = timed({ freq: "daily" }, "2026-01-01T09:00:00Z")
    expect(isOccurrence(endless, new Date("2076-01-01T09:00:00Z"))).toBe(true)
    expect(isOccurrence(endless, new Date("2076-01-01T09:00:01Z"))).toBe(false)
  })
})

describe("countBefore", () => {
  test("counts occurrences strictly before", () => {
    const series = timed(
      { freq: "weekly", byWeekday: [1, 3] },
      "2026-03-04T09:00:00Z"
    )
    expect(countBefore(series, new Date("2026-03-04T09:00:00Z"))).toBe(0)
    expect(countBefore(series, new Date("2026-03-09T09:00:00Z"))).toBe(1)
    expect(countBefore(series, new Date("2026-03-16T09:00:00Z"))).toBe(3)
    // Between occurrences: everything earlier.
    expect(countBefore(series, new Date("2026-03-10T09:00:00Z"))).toBe(2)
    expect(countBefore(series, new Date("2026-01-01T00:00:00Z"))).toBe(0)
  })

  test("is the index of the occurrence", () => {
    const series = timed({ freq: "monthly" }, "2026-01-31T09:00:00Z")
    const result = expandSeries(series, window(FAR_PAST, FAR_FUTURE), {
      limit: 20,
    })
    for (const occurrence of result) {
      expect(countBefore(series, occurrence.occurrence)).toBe(occurrence.index)
    }
  })

  test("caps at the number of occurrences once the series is over", () => {
    const series = timed(
      { freq: "daily", ends: { kind: "count", count: 3 } },
      "2026-03-04T09:00:00Z"
    )
    expect(countBefore(series, new Date("2030-01-01T00:00:00Z"))).toBe(3)
  })
})

describe("dayBefore", () => {
  test("is the local day before the occurrence", () => {
    const series = timed({ freq: "daily" }, "2026-01-02T04:00:00Z", {
      timeZone: "America/New_York",
    })
    // 04:00Z on Jan 2 is Jan 1, 23:00 in New York.
    expect(dayBefore(series, new Date("2026-01-02T04:00:00Z"))).toBe(
      "2025-12-31"
    )
    expect(dayBefore(series, new Date("2026-03-01T15:00:00Z"))).toBe(
      "2026-02-28"
    )
  })

  test("is the UTC day before for all-day series", () => {
    const series = allDay({ freq: "daily" }, "2026-03-01")
    expect(dayBefore(series, new Date("2026-03-01T00:00:00Z"))).toBe(
      "2026-02-28"
    )
    expect(dayBefore(series, new Date("2028-03-01T00:00:00Z"))).toBe(
      "2028-02-29"
    )
  })

  test("truncating with the result excludes the occurrence", () => {
    const series = timed({ freq: "daily" }, "2026-01-02T04:00:00Z", {
      timeZone: "America/New_York",
    })
    const cut = new Date("2026-01-10T04:00:00Z")
    const truncated: SeriesInput = {
      ...series,
      rule: {
        ...series.rule,
        ends: { kind: "until", date: dayBefore(series, cut) },
      },
    }
    const result = expandSeries(truncated, window(FAR_PAST, FAR_FUTURE))
    expect(result[result.length - 1].start.toISOString()).toBe(
      "2026-01-09T04:00:00.000Z"
    )
  })
})

describe("fast-forward", () => {
  test("a never-ending daily series queried 50 years later is instant and exact", () => {
    const series = timed({ freq: "daily" }, "2026-01-01T14:00:00Z", {
      timeZone: "America/New_York",
    })
    const started = performance.now()
    const result = expandSeries(
      series,
      window("2076-01-01T00:00:00Z", "2076-01-04T00:00:00Z")
    )
    expect(performance.now() - started).toBeLessThan(50)
    expect(result.map((occurrence) => occurrence.start.toISOString())).toEqual([
      "2076-01-01T14:00:00.000Z",
      "2076-01-02T14:00:00.000Z",
      "2076-01-03T14:00:00.000Z",
    ])
    // 50 years and 12 leap days after the start.
    expect(result[0].index).toBe(18_262)
  })

  test("weekly, monthly and yearly queries far away are fast", () => {
    const rules: RecurrenceRule[] = [
      {
        freq: "weekly",
        interval: 1,
        byWeekday: [1, 3],
        ends: { kind: "never" },
      },
      {
        freq: "monthly",
        interval: 1,
        monthly: { kind: "weekday", nth: -1 },
        ends: { kind: "never" },
      },
      { freq: "yearly", interval: 1, ends: { kind: "never" } },
    ]
    const started = performance.now()
    for (const rule of rules) {
      const series = timed(rule, "2026-03-04T09:00:00Z", {
        timeZone: "Europe/Berlin",
      })
      expandSeries(
        series,
        window("9000-01-01T00:00:00Z", "9000-03-01T00:00:00Z")
      )
    }
    expect(performance.now() - started).toBeLessThan(200)
  })

  test("a limit keeps a huge window cheap", () => {
    const series = timed({ freq: "daily" }, "2026-01-01T09:00:00Z")
    const started = performance.now()
    const result = expandSeries(
      series,
      window(FAR_PAST, "9000-01-01T00:00:00Z"),
      {
        limit: 10,
      }
    )
    expect(result).toHaveLength(10)
    expect(performance.now() - started).toBeLessThan(50)
  })

  // The fast-forwarded answer must equal the full walk from the start,
  // indexes included, for every kind of rule and zone.
  const rules: [string, RecurrenceRule, boolean][] = [
    ["daily", { freq: "daily", interval: 1, ends: { kind: "never" } }, false],
    [
      "daily x5",
      { freq: "daily", interval: 5, ends: { kind: "never" } },
      false,
    ],
    [
      "weekly multi",
      {
        freq: "weekly",
        interval: 1,
        byWeekday: [0, 2, 6],
        ends: { kind: "never" },
      },
      false,
    ],
    [
      "weekly x3 off-start",
      { freq: "weekly", interval: 3, byWeekday: [5], ends: { kind: "never" } },
      false,
    ],
    [
      "monthly day 31",
      { freq: "monthly", interval: 1, ends: { kind: "never" } },
      false,
    ],
    [
      "monthly x5 nth",
      {
        freq: "monthly",
        interval: 5,
        monthly: { kind: "weekday", nth: 3 },
        ends: { kind: "never" },
      },
      false,
    ],
    [
      "monthly last",
      {
        freq: "monthly",
        interval: 1,
        monthly: { kind: "weekday", nth: -1 },
        ends: { kind: "never" },
      },
      false,
    ],
    [
      "yearly feb 29",
      { freq: "yearly", interval: 1, ends: { kind: "never" } },
      true,
    ],
    [
      "until",
      {
        freq: "daily",
        interval: 2,
        ends: { kind: "until", date: "2031-05-05" },
      },
      false,
    ],
  ]

  for (const [name, rule, leap] of rules) {
    for (const timeZone of ["America/New_York", "Europe/Berlin", "UTC"]) {
      test(`${name} in ${timeZone} equals the full walk`, () => {
        const start = leap
          ? "2024-02-29T01:30:00Z"
          : name === "monthly day 31"
            ? "2026-01-31T01:30:00Z"
            : "2026-03-04T01:30:00Z"
        const series = timed(rule, start, { timeZone, hours: 30 })
        const full = expandSeries(series, window(FAR_PAST, FAR_FUTURE), {
          limit: 100_000,
        })
        for (const [from, to] of [
          ["2026-06-01T00:00:00Z", "2026-08-01T00:00:00Z"],
          ["2028-02-28T12:00:00Z", "2028-03-02T00:00:00Z"],
          ["2030-10-25T00:00:00Z", "2030-11-05T00:00:00Z"],
          ["2040-01-01T00:00:00Z", "2041-01-01T00:00:00Z"],
        ] as const) {
          const fromMs = Date.parse(from)
          const toMs = Date.parse(to)
          const expected = full.filter(
            (occurrence) =>
              occurrence.start.getTime() < toMs &&
              occurrence.end.getTime() > fromMs
          )
          const actual = expandSeries(series, window(from, to), {
            limit: 100_000,
          })
          expect(
            actual.map((occurrence) => [
              occurrence.start.getTime(),
              occurrence.index,
            ])
          ).toEqual(
            expected.map((occurrence) => [
              occurrence.start.getTime(),
              occurrence.index,
            ])
          )
        }
      })
    }
  }
})

describe("recurrenceRuleSchema", () => {
  test("accepts a minimal rule", () => {
    const rule: RecurrenceRule = {
      freq: "daily",
      interval: 1,
      ends: { kind: "never" },
    }
    expect(recurrenceRuleSchema.parse(rule)).toEqual(rule)
  })

  test("dedupes and sorts weekdays", () => {
    const parsed = recurrenceRuleSchema.parse({
      freq: "weekly",
      interval: 2,
      byWeekday: [5, 1, 5, 3, 1],
      ends: { kind: "count", count: 10 },
    })
    expect(parsed.byWeekday).toEqual([1, 3, 5])
  })

  test("accepts monthly options and until dates", () => {
    expect(
      recurrenceRuleSchema.parse({
        freq: "monthly",
        interval: 1,
        monthly: { kind: "weekday", nth: -1 },
        ends: { kind: "until", date: "2028-02-29" },
      })
    ).toEqual({
      freq: "monthly",
      interval: 1,
      monthly: { kind: "weekday", nth: -1 },
      ends: { kind: "until", date: "2028-02-29" },
    })
  })

  test("rejects what does not fit the frequency", () => {
    const base = { interval: 1, ends: { kind: "never" } }
    expect(
      recurrenceRuleSchema.safeParse({ ...base, freq: "daily", byWeekday: [1] })
        .success
    ).toBe(false)
    expect(
      recurrenceRuleSchema.safeParse({
        ...base,
        freq: "weekly",
        monthly: { kind: "day" },
      }).success
    ).toBe(false)
    expect(
      recurrenceRuleSchema.safeParse({ ...base, freq: "weekly", byWeekday: [] })
        .success
    ).toBe(false)
  })

  test("rejects bad values and unknown keys", () => {
    const base = { freq: "daily", interval: 1, ends: { kind: "never" } }
    const bad: unknown[] = [
      { ...base, interval: 0 },
      { ...base, interval: 100 },
      { ...base, interval: 1.5 },
      { ...base, freq: "hourly" },
      { ...base, extra: true },
      { ...base, ends: { kind: "never", extra: 1 } },
      { ...base, ends: { kind: "count", count: 0 } },
      { ...base, ends: { kind: "count", count: 731 } },
      { ...base, ends: { kind: "until", date: "2026-02-30" } },
      { ...base, ends: { kind: "until", date: "2026-2-3" } },
      { ...base, ends: { kind: "until", date: "2026-03-08T00:00:00Z" } },
      { ...base, ends: { kind: "forever" } },
      { freq: "weekly", interval: 1, byWeekday: [7], ends: { kind: "never" } },
      {
        freq: "monthly",
        interval: 1,
        monthly: { kind: "weekday", nth: 5 },
        ends: { kind: "never" },
      },
      {
        freq: "monthly",
        interval: 1,
        monthly: { kind: "weekday", nth: 0 },
        ends: { kind: "never" },
      },
      null,
      "daily",
    ]
    for (const value of bad) {
      expect(recurrenceRuleSchema.safeParse(value).success).toBe(false)
    }
  })
})

describe("sameRule", () => {
  const weekly: RecurrenceRule = {
    freq: "weekly",
    interval: 1,
    byWeekday: [1, 3],
    ends: { kind: "never" },
  }

  test("null only equals null", () => {
    expect(sameRule(null, null)).toBe(true)
    expect(sameRule(weekly, null)).toBe(false)
    expect(sameRule(null, weekly)).toBe(false)
  })

  test("compares by value, not by reference or order", () => {
    expect(sameRule(weekly, { ...weekly, byWeekday: [3, 1] })).toBe(true)
    expect(sameRule(weekly, { ...weekly, byWeekday: [1] })).toBe(false)
    expect(sameRule(weekly, { ...weekly, interval: 2 })).toBe(false)
    expect(
      sameRule(weekly, { ...weekly, ends: { kind: "count", count: 3 } })
    ).toBe(false)
    expect(
      sameRule(
        { ...weekly, ends: { kind: "until", date: "2026-01-01" } },
        { ...weekly, ends: { kind: "until", date: "2026-01-02" } }
      )
    ).toBe(false)
  })

  test("an absent monthly option equals by day", () => {
    const monthly: RecurrenceRule = {
      freq: "monthly",
      interval: 1,
      ends: { kind: "never" },
    }
    expect(sameRule(monthly, { ...monthly, monthly: { kind: "day" } })).toBe(
      true
    )
    expect(
      sameRule(monthly, { ...monthly, monthly: { kind: "weekday", nth: 1 } })
    ).toBe(false)
    expect(
      sameRule(
        { ...monthly, monthly: { kind: "weekday", nth: 1 } },
        { ...monthly, monthly: { kind: "weekday", nth: -1 } }
      )
    ).toBe(false)
  })
})

describe("isValidTimeZone", () => {
  test("accepts IANA zones", () => {
    expect(isValidTimeZone("America/Sao_Paulo")).toBe(true)
    expect(isValidTimeZone("Europe/Berlin")).toBe(true)
    expect(isValidTimeZone("UTC")).toBe(true)
  })

  test("rejects unknown, empty and oversized values", () => {
    expect(isValidTimeZone("Mars/Olympus")).toBe(false)
    expect(isValidTimeZone("")).toBe(false)
    expect(isValidTimeZone("A".repeat(65))).toBe(false)
    // @ts-expect-error not a string
    expect(isValidTimeZone(undefined)).toBe(false)
  })
})

describe("zone offsets", () => {
  // The bucketed cache must agree with Intl everywhere, DST edges included.
  const zones: [string, string, string][] = [
    ["America/Sao_Paulo", "2017-01-01T00:00:00Z", "2020-01-01T00:00:00Z"],
    ["America/New_York", "2024-01-01T00:00:00Z", "2026-01-01T00:00:00Z"],
    ["Australia/Lord_Howe", "2024-01-01T00:00:00Z", "2025-06-01T00:00:00Z"],
    ["Africa/Casablanca", "2020-01-01T00:00:00Z", "2022-01-01T00:00:00Z"],
    ["Pacific/Apia", "2011-06-01T00:00:00Z", "2012-06-01T00:00:00Z"],
    ["Asia/Kolkata", "2024-01-01T00:00:00Z", "2024-03-01T00:00:00Z"],
  ]

  for (const [zone, from, to] of zones) {
    test(`${zone} matches Intl every 15 minutes`, () => {
      const step = 15 * 60 * 1000
      for (let t = Date.parse(from); t < Date.parse(to); t += step) {
        expect(offsetAt(zone, t)).toBe(offsetAtExact(zone, t))
      }
    })
  }

  test("a repeat visit of a transition day stays exact", () => {
    // Sao Paulo's 2018 DST started at 2018-11-04 00:00 local (03:00Z).
    const before = Date.parse("2018-11-04T02:59:59Z")
    const after = Date.parse("2018-11-04T03:00:00Z")
    for (let round = 0; round < 2; round++) {
      expect(offsetAt("America/Sao_Paulo", before)).toBe(-3 * HOUR)
      expect(offsetAt("America/Sao_Paulo", after)).toBe(-2 * HOUR)
    }
  })

  test("New York wall clocks across both transitions", () => {
    const zone = "America/New_York"
    // Spring forward 2025-03-09 02:00 does not exist: it lands at 03:00 EDT.
    expect(
      new Date(
        wallClockToInstant(zone, Date.parse("2025-03-09T02:30:00Z"))
      ).toISOString()
    ).toBe("2025-03-09T07:30:00.000Z")
    // Fall back 2025-11-02 01:30 happens twice: the earlier (EDT) wins.
    expect(
      new Date(
        wallClockToInstant(zone, Date.parse("2025-11-02T01:30:00Z"))
      ).toISOString()
    ).toBe("2025-11-02T05:30:00.000Z")
  })

  test("Sao Paulo historic DST keeps the wall clock of a daily series", () => {
    const series = timed({ freq: "daily" }, "2018-10-30T12:00:00Z", {
      timeZone: "America/Sao_Paulo",
    })
    // 09:00 local is 12:00Z at -03 and 11:00Z once DST (-02) begins.
    const found = expandSeries(series, {
      from: new Date("2018-11-01T00:00:00Z"),
      to: new Date("2018-11-09T00:00:00Z"),
    }).map((o) => o.start.toISOString())
    expect(found).toEqual([
      "2018-11-01T12:00:00.000Z",
      "2018-11-02T12:00:00.000Z",
      "2018-11-03T12:00:00.000Z",
      "2018-11-04T11:00:00.000Z",
      "2018-11-05T11:00:00.000Z",
      "2018-11-06T11:00:00.000Z",
      "2018-11-07T11:00:00.000Z",
      "2018-11-08T11:00:00.000Z",
    ])
  })
})

describe("startsBefore", () => {
  const series = timed({ freq: "daily" }, "2026-01-01T10:00:00Z", { hours: 30 })
  const range = {
    from: new Date("2026-01-05T00:00:00Z"),
    to: new Date("2026-01-10T00:00:00Z"),
  }

  test("stops at the instant, though the window is wider", () => {
    const all = expandSeries(series, range).map((o) => o.start.toISOString())
    const cut = expandSeries(series, range, {
      startsBefore: Date.parse("2026-01-07T10:00:00Z"),
    }).map((o) => o.start.toISOString())
    expect(cut).toEqual(
      all.filter((start) => start < "2026-01-07T10:00:00.000Z")
    )
    expect(cut.length).toBeGreaterThan(0)
  })

  test("still counts occurrences that began before an empty-looking window", () => {
    // A 30 hour occurrence started before `from` overlaps it, and starts
    // before `startsBefore`, even though `startsBefore` is not past `from`.
    const early = expandSeries(series, range, {
      startsBefore: Date.parse("2026-01-04T12:00:00Z"),
    }).map((o) => o.start.toISOString())
    expect(early).toEqual(["2026-01-04T10:00:00.000Z"])
  })

  test("nothing starts before the first occurrence", () => {
    expect(expandSeries(series, range, { startsBefore: 0 })).toEqual([])
  })
})
