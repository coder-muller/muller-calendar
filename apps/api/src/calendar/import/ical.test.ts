import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expandSeries, type SeriesInput } from "../recurrence"
import { EVENT_DESCRIPTION_MAX, EVENT_TITLE_MAX } from "../shared"
import { parseIcs } from "./ical"
import {
  MAXIMUM_IMPORT_EVENTS,
  type ImportEvent,
  type ParsedCalendar,
} from "./types"

const FIXTURE = readFileSync(
  join(import.meta.dir, "__fixtures__", "google-export.ics"),
  "utf8"
)
const OPTIONS = { fallbackTimeZone: "America/Sao_Paulo" }

function parse(text: string, options = OPTIONS): ParsedCalendar {
  const result = parseIcs(text, options)
  if (!result.ok) throw new Error(`parse failed: ${result.reason}`)
  return result.calendar
}

const calendar = parse(FIXTURE)

function eventOf(key: string): ImportEvent {
  const found = calendar.events.find((event) => event.key === key)
  if (!found) throw new Error(`no event ${key}`)
  return found
}

function span(event: { startsAt: Date; endsAt: Date }) {
  return [event.startsAt.toISOString(), event.endsAt.toISOString()]
}

function skippedOf(title: string) {
  const found = calendar.skipped.find((item) => item.title === title)
  if (!found) throw new Error(`no skipped ${title}`)
  return found
}

/** A minimal calendar around some VEVENT bodies. */
function wrap(events: string[], header: string[] = []) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    ...header,
    ...events.map((body) => `BEGIN:VEVENT\r\n${body}\r\nEND:VEVENT`),
    "END:VCALENDAR",
    "",
  ].join("\r\n")
}

describe("calendar header", () => {
  test("reads the name and time zone", () => {
    expect(calendar.name).toBe("Pessoal")
    expect(calendar.timeZone).toBe("America/Sao_Paulo")
  })

  test("an empty name or an unknown zone becomes null", () => {
    const parsed = parse(
      wrap([], ["X-WR-CALNAME:   ", "X-WR-TIMEZONE:Mars/Olympus"])
    )
    expect(parsed.name).toBeNull()
    expect(parsed.timeZone).toBeNull()
  })

  test("unescapes the calendar name", () => {
    expect(parse(wrap([], ["X-WR-CALNAME:Casa\\, trabalho"])).name).toBe(
      "Casa, trabalho"
    )
  })
})

describe("single events", () => {
  test("timed event in a TZID, with an HTML description and a Meet call", () => {
    const event = eventOf("single-tz@google.com")
    expect(event.title).toBe("Reunião de alinhamento ☕")
    expect(event.allDay).toBe(false)
    expect(span(event)).toEqual([
      "2026-03-10T17:00:00.000Z",
      "2026-03-10T18:30:00.000Z",
    ])
    expect(event.recurrence).toBeNull()
    expect(event.timeZone).toBeNull()
    expect(event.exdates).toEqual([])
    expect(event.overrides).toEqual([])
    expect(event.description).toBe(
      "Pauta\n\n- Item um\n- Item & dois\ndocumento (https://example.com/doc) e https://example.com/x fim"
    )
    expect(event.links).toEqual([
      "https://meet.google.com/abc-defg-hij",
      "https://example.com/agenda",
    ])
  })

  test("UTC event, plain description, Meet block removed", () => {
    const event = eventOf("single-utc@google.com")
    expect(event.title).toBe("Revisão trimestral, metas; números")
    expect(span(event)).toEqual([
      "2026-03-11T17:00:00.000Z",
      "2026-03-11T18:00:00.000Z",
    ])
    expect(event.description).toBe(
      "Revisão trimestral, números e metas; ver doc.\n\nEntrar: https://zoom.us/j/123456789?pwd=abc"
    )
    expect(event.description).not.toContain("::~")
    expect(event.description).not.toContain("Meet")
    expect(event.links).toEqual([
      "https://meet.google.com/xyz-wxyz-abc",
      "https://zoom.us/j/123456789?pwd=abc",
    ])
  })

  test("floating time is read in the calendar zone", () => {
    const event = eventOf("single-floating@google.com")
    expect(span(event)).toEqual([
      "2026-03-12T12:00:00.000Z",
      "2026-03-12T13:00:00.000Z",
    ])
    // ftp:// is not a link
    expect(event.links).toEqual([])
  })

  test("floating time without X-WR-TIMEZONE uses the fallback zone", () => {
    const text = wrap([
      "UID:f@x\r\nDTSTART:20260312T090000\r\nDTEND:20260312T100000\r\nSUMMARY:F",
    ])
    const [event] = parse(text, { fallbackTimeZone: "Europe/Lisbon" }).events
    expect(event && span(event)).toEqual([
      "2026-03-12T09:00:00.000Z",
      "2026-03-12T10:00:00.000Z",
    ])
    const [summer] = parse(text.replaceAll("20260312", "20260712"), {
      fallbackTimeZone: "Europe/Lisbon",
    }).events
    expect(summer && span(summer)).toEqual([
      "2026-07-12T08:00:00.000Z",
      "2026-07-12T09:00:00.000Z",
    ])
  })

  test("all-day event: UTC midnights, end exclusive", () => {
    const event = eventOf("single-allday@google.com")
    expect(event.allDay).toBe(true)
    expect(span(event)).toEqual([
      "2026-03-15T00:00:00.000Z",
      "2026-03-16T00:00:00.000Z",
    ])
    expect(event.title).toBe("Dia de folga 🌴")
  })

  test("all-day event with several days", () => {
    const event = eventOf("multi-day@google.com")
    expect(event.allDay).toBe(true)
    expect(span(event)).toEqual([
      "2026-03-20T00:00:00.000Z",
      "2026-03-24T00:00:00.000Z",
    ])
  })

  test("zero-duration timed event gets 15 minutes", () => {
    const event = eventOf("zero-duration@google.com")
    expect(span(event)).toEqual([
      "2026-03-25T13:00:00.000Z",
      "2026-03-25T13:15:00.000Z",
    ])
  })

  test("a cancelled single is only counted", () => {
    expect(
      calendar.events.some((event) => event.key.startsWith("cancelled-single"))
    ).toBe(false)
    expect(
      calendar.skipped.some((item) => item.title === "Reunião cancelada")
    ).toBe(false)
    expect(calendar.cancelled).toBe(1)
  })

  test("an event over 366 days is skipped as too_long", () => {
    expect(skippedOf("Sabático")).toEqual({
      title: "Sabático",
      start: "2026-01-01",
      reason: "too_long",
    })
  })

  test("a missing title becomes (Sem título)", () => {
    expect(eventOf("no-summary@google.com").title).toBe("(Sem título)")
  })

  test("a 250-character title is cut to 200 with an ellipsis", () => {
    const event = eventOf("long-title@google.com")
    expect(event.title.length).toBeLessThanOrEqual(EVENT_TITLE_MAX)
    expect(event.title.endsWith("…")).toBe(true)
    expect(event.title.startsWith("Título comprido ação")).toBe(true)
  })

  test("a description over 5000 characters is cut", () => {
    const event = eventOf("long-description@google.com")
    expect(event.description?.length).toBeLessThanOrEqual(EVENT_DESCRIPTION_MAX)
    expect(event.description?.endsWith("…")).toBe(true)
  })

  test("links: video calls from the description, capped at five", () => {
    const event = eventOf("single-allday@google.com")
    expect(event.links).toEqual([
      "https://zoom.us/j/1",
      "https://zoom.us/j/2",
      "https://teams.microsoft.com/l/meetup-join/abc",
      "https://whereby.com/sala",
      "https://acme.webex.com/meet/ana",
    ])
    // the description keeps every URL, including the non-video one
    expect(event.description).toContain("https://example.com/not-video")
  })

  test("adjustments count what was changed", () => {
    expect(calendar.adjustments).toEqual({
      titleTruncated: 1,
      descriptionTruncated: 1,
      // ftp:// URL + the sixth video link
      linksDropped: 2,
      durationExtended: 1,
    })
  })
})

describe("recurring series", () => {
  test("weekly on MO,WE,FR until a UTC instant", () => {
    const event = eventOf("weekly-mwf@google.com")
    expect(event.recurrence).toEqual({
      freq: "weekly",
      interval: 1,
      byWeekday: [1, 3, 5],
      // 2026-06-30T02:59:59Z is still June 29 in São Paulo
      ends: { kind: "until", date: "2026-06-29" },
    })
    expect(event.timeZone).toBe("America/Sao_Paulo")
    expect(span(event)).toEqual([
      "2026-03-02T13:00:00.000Z",
      "2026-03-02T14:00:00.000Z",
    ])
  })

  test("weekly every 2 weeks", () => {
    expect(eventOf("weekly-biweekly@google.com").recurrence).toEqual({
      freq: "weekly",
      interval: 2,
      byWeekday: [2, 4],
      ends: { kind: "never" },
    })
  })

  test("daily with COUNT", () => {
    expect(eventOf("daily-count@google.com").recurrence).toEqual({
      freq: "daily",
      interval: 1,
      ends: { kind: "count", count: 10 },
    })
  })

  test("monthly on the day of the month", () => {
    expect(eventOf("monthly-day@google.com").recurrence).toEqual({
      freq: "monthly",
      interval: 1,
      monthly: { kind: "day" },
      ends: { kind: "never" },
    })
  })

  test("monthly on the 2nd Tuesday", () => {
    expect(eventOf("monthly-2tu@google.com").recurrence).toEqual({
      freq: "monthly",
      interval: 1,
      monthly: { kind: "weekday", nth: 2 },
      ends: { kind: "count", count: 6 },
    })
  })

  test("monthly on the last Friday", () => {
    expect(eventOf("monthly-last-fri@google.com").recurrence).toEqual({
      freq: "monthly",
      interval: 1,
      monthly: { kind: "weekday", nth: -1 },
      ends: { kind: "never" },
    })
  })

  test("yearly all-day (birthday) has no zone", () => {
    const event = eventOf("yearly-birthday@google.com")
    expect(event.allDay).toBe(true)
    expect(event.timeZone).toBeNull()
    expect(event.recurrence).toEqual({
      freq: "yearly",
      interval: 1,
      ends: { kind: "never" },
    })
  })

  test("EXDATEs become instants; one that is not an occurrence is dropped", () => {
    const event = eventOf("weekly-exdates@google.com")
    expect(event.exdates.map((date) => date.toISOString())).toEqual([
      "2026-03-12T13:00:00.000Z",
      "2026-03-26T13:00:00.000Z",
    ])
  })

  test("all-day EXDATE;VALUE=DATE is a UTC midnight", () => {
    const event = eventOf("allday-exdate@google.com")
    expect(event.recurrence).toEqual({
      freq: "daily",
      interval: 1,
      ends: { kind: "count", count: 5 },
    })
    expect(event.exdates.map((date) => date.toISOString())).toEqual([
      "2026-05-12T00:00:00.000Z",
    ])
  })

  test("an edited and a cancelled occurrence, override before its master", () => {
    const event = eventOf("series-override@google.com")
    expect(event.title).toBe("Sync semanal")
    expect(event.overrides).toEqual([
      {
        key: "series-override@google.com#2026-03-09T12:00:00.000Z",
        originalStart: new Date("2026-03-09T12:00:00.000Z"),
        title: "Sync (adiada)",
        description: "Adiada por conflito",
        allDay: false,
        startsAt: new Date("2026-03-09T14:00:00.000Z"),
        endsAt: new Date("2026-03-09T15:00:00.000Z"),
        links: [],
      },
    ])
    expect(event.exdates.map((date) => date.toISOString())).toEqual([
      "2026-03-16T12:00:00.000Z",
    ])
  })

  test("an override whose master is absent is a standalone event", () => {
    const event = eventOf("lone-instance@google.com#2026-04-01T18:00:00.000Z")
    expect(event.title).toBe("Instância de outra agenda")
    expect(span(event)).toEqual([
      "2026-04-01T19:00:00.000Z",
      "2026-04-01T20:00:00.000Z",
    ])
    expect(event.recurrence).toBeNull()
  })

  test("a DST-crossing weekly series keeps the wall clock", () => {
    const event = eventOf("dst-weekly@google.com")
    expect(event.timeZone).toBe("America/New_York")
    expect(event.recurrence).toEqual({
      freq: "weekly",
      interval: 1,
      byWeekday: [1],
      ends: { kind: "count", count: 4 },
    })
    const input: SeriesInput = {
      rule: event.recurrence!,
      start: event.startsAt,
      end: event.endsAt,
      allDay: false,
      timeZone: event.timeZone,
    }
    const starts = expandSeries(input, {
      from: event.startsAt,
      to: new Date("2026-06-01T00:00:00Z"),
    }).map((occurrence) => occurrence.start.toISOString())
    // US DST began on 2026-03-08: 09:00 local is 14:00Z, then 13:00Z
    expect(starts).toEqual([
      "2026-03-02T14:00:00.000Z",
      "2026-03-09T13:00:00.000Z",
      "2026-03-16T13:00:00.000Z",
      "2026-03-23T13:00:00.000Z",
    ])
  })

  test("a UTC-start series in the calendar zone", () => {
    const event = eventOf("weekly-utc-start@google.com")
    expect(event.timeZone).toBe("America/Sao_Paulo")
    expect(event.recurrence?.byWeekday).toEqual([2])
  })

  test("a UTC-start series falls back to UTC when the zone has DST", () => {
    const text = wrap([
      "UID:u@x\r\nDTSTART:20260303T230000Z\r\nDTEND:20260304T000000Z\r\nRRULE:FREQ=WEEKLY;COUNT=40;BYDAY=TU\r\nSUMMARY:U",
    ])
    const [event] = parse(text, { fallbackTimeZone: "America/New_York" }).events
    if (!event?.recurrence) throw new Error("expected a series")
    const input: SeriesInput = {
      rule: event.recurrence,
      start: event.startsAt,
      end: event.endsAt,
      allDay: false,
      timeZone: event.timeZone,
    }
    const starts = expandSeries(input, {
      from: event.startsAt,
      to: new Date("2027-01-01T00:00:00Z"),
    }).map((occurrence) => occurrence.start.toISOString())
    // the UTC clock is kept across New York's DST: always 23:00Z
    expect(starts).toHaveLength(40)
    expect(starts.every((start) => start.includes("T23:00:00"))).toBe(true)
    expect(event.timeZone).toBe("UTC")
  })
})

describe("unsupported or mismatching series", () => {
  test("BYMONTHDAY=1,15 is skipped, its edited occurrence is kept as a single", () => {
    const item = skippedOf("Pagamentos")
    expect(item.reason).toBe("unsupported_recurrence")
    expect(item.detail).toContain("BYMONTHDAY=1,15")
    expect(item.start).toBe("2026-04-01T12:00:00.000Z")
    const lone = eventOf(
      "unsupported-monthdays@google.com#2026-04-15T12:00:00.000Z"
    )
    expect(lone.title).toBe("Pagamento (remarcado)")
    expect(span(lone)).toEqual([
      "2026-04-15T17:00:00.000Z",
      "2026-04-15T18:00:00.000Z",
    ])
  })

  test("BYSETPOS=-1 over weekdays is skipped", () => {
    const item = skippedOf("Último dia útil")
    expect(item.reason).toBe("unsupported_recurrence")
    expect(item.detail).toContain("BYSETPOS=-1")
  })

  test("FREQ=HOURLY is skipped", () => {
    const item = skippedOf("A cada hora")
    expect(item.reason).toBe("unsupported_recurrence")
    expect(item.detail).toContain("FREQ=HOURLY")
  })

  test("COUNT=1000 is skipped", () => {
    const item = skippedOf("Diário sem fim")
    expect(item.reason).toBe("unsupported_recurrence")
    expect(item.detail).toContain("COUNT=1000")
  })

  test("a weekly rule whose weeks the engine cannot reproduce is caught by verification", () => {
    const item = skippedOf("Domingos alternados")
    expect(item.reason).toBe("recurrence_mismatch")
    expect(item.detail).toContain("INTERVAL=2")
    expect(item.detail).toContain("differs at")
  })

  test("several RRULEs or an RDATE are unsupported", () => {
    const parsed = parse(
      wrap([
        "UID:a@x\r\nDTSTART:20260302T100000Z\r\nDTEND:20260302T110000Z\r\nRRULE:FREQ=DAILY;COUNT=2\r\nRRULE:FREQ=DAILY;COUNT=3\r\nSUMMARY:Two",
        "UID:b@x\r\nDTSTART:20260302T100000Z\r\nDTEND:20260302T110000Z\r\nRRULE:FREQ=DAILY;COUNT=2\r\nRDATE:20260320T100000Z\r\nSUMMARY:Rdate",
        "UID:c@x\r\nDTSTART:20260302T100000Z\r\nDTEND:20260302T110000Z\r\nRRULE:FREQ=WEEKLY;BYHOUR=9,10\r\nSUMMARY:Hours",
      ])
    )
    expect(parsed.events).toEqual([])
    expect(parsed.skipped.map((item) => [item.title, item.reason])).toEqual([
      ["Two", "unsupported_recurrence"],
      ["Rdate", "unsupported_recurrence"],
      ["Hours", "unsupported_recurrence"],
    ])
  })

  test("a series in a custom (non-IANA) VTIMEZONE is skipped as invalid_time", () => {
    const tz = [
      "BEGIN:VTIMEZONE",
      "TZID:Custom Zone",
      "BEGIN:STANDARD",
      "TZOFFSETFROM:+0200",
      "TZOFFSETTO:+0200",
      "DTSTART:19700101T000000",
      "END:STANDARD",
      "END:VTIMEZONE",
    ]
    const parsed = parse(
      wrap(
        [
          'UID:s@x\r\nDTSTART;TZID="Custom Zone":20260302T100000\r\nDTEND;TZID="Custom Zone":20260302T110000\r\nSUMMARY:Single',
          'UID:r@x\r\nDTSTART;TZID="Custom Zone":20260302T100000\r\nDTEND;TZID="Custom Zone":20260302T110000\r\nRRULE:FREQ=DAILY;COUNT=3\r\nSUMMARY:Series',
          "UID:n@x\r\nDTSTART;TZID=Nowhere/Land:20260302T100000\r\nDTEND;TZID=Nowhere/Land:20260302T110000\r\nSUMMARY:Unknown",
        ],
        tz
      )
    )
    // converted through the VTIMEZONE: 10:00 at +02:00 is 08:00Z
    expect(parsed.events.map((event) => [event.title, ...span(event)])).toEqual(
      [["Single", "2026-03-02T08:00:00.000Z", "2026-03-02T09:00:00.000Z"]]
    )
    expect(parsed.skipped.map((item) => [item.title, item.reason])).toEqual([
      ["Series", "invalid_time"],
      ["Unknown", "invalid_time"],
    ])
    expect(parsed.skipped[0]?.detail).toContain("Custom Zone")
  })

  test("more than 1000 cancelled occurrences is too_many_exdates", () => {
    const exdates: string[] = []
    const first = Date.UTC(2026, 2, 3)
    for (let day = 0; day < 1001; day++) {
      const date = new Date(first + day * 86_400_000)
      exdates.push(
        `EXDATE;VALUE=DATE:${date.toISOString().slice(0, 10).replaceAll("-", "")}`
      )
    }
    const parsed = parse(
      wrap([
        [
          "UID:many@x",
          "DTSTART;VALUE=DATE:20260301",
          "DTEND;VALUE=DATE:20260302",
          "RRULE:FREQ=DAILY",
          ...exdates,
          "SUMMARY:Many",
        ].join("\r\n"),
      ])
    )
    expect(parsed.events).toEqual([])
    expect(parsed.skipped).toHaveLength(1)
    expect(parsed.skipped[0]?.reason).toBe("too_many_exdates")
  })
})

const override = (sequence: number, title: string) =>
  `UID:s@x\r\nRECURRENCE-ID:20260303T100000Z\r\nDTSTART:20260303T120000Z\r\nDTEND:20260303T130000Z\r\nSEQUENCE:${sequence}\r\nSUMMARY:${title}`

const sp = (body: string) =>
  wrap(
    [`UID:r@x\r\n${body}\r\nSUMMARY:R`],
    ["X-WR-TIMEZONE:America/Sao_Paulo"]
  )

describe("regressions from the end-to-end check", () => {
  test.each([
    ["FREQ=YEARLY", "20160229", "20160301"],
    ["FREQ=YEARLY;COUNT=3", "20160229", "20160301"],
    ["FREQ=MONTHLY;COUNT=12", "20260129", "20260130"],
    ["FREQ=MONTHLY;COUNT=12", "20260130", "20260131"],
    ["FREQ=MONTHLY", "20260130", "20260131"],
  ])("%s starting %s keeps only real dates", (rrule, start, end) => {
    const parsed = parse(
      sp(
        `DTSTART;VALUE=DATE:${start}\r\nDTEND;VALUE=DATE:${end}\r\nRRULE:${rrule}`
      )
    )
    expect(parsed.skipped).toEqual([])
    const [event] = parsed.events
    if (!event?.recurrence) throw new Error("expected a series")
    const days = expandSeries(
      {
        rule: event.recurrence,
        start: event.startsAt,
        end: event.endsAt,
        allDay: true,
        timeZone: null,
      },
      { from: event.startsAt, to: new Date("2034-01-01T00:00:00Z") }
    ).map((occurrence) => occurrence.start.toISOString().slice(0, 10))
    if (rrule.startsWith("FREQ=YEARLY;COUNT=3")) {
      expect(days).toEqual(["2016-02-29", "2020-02-29", "2024-02-29"])
    } else if (rrule === "FREQ=YEARLY") {
      expect(days.slice(0, 3)).toEqual([
        "2016-02-29",
        "2020-02-29",
        "2024-02-29",
      ])
    } else {
      // no February occurrence for the 29th (2026) or the 30th
      expect(days.some((day) => day.startsWith("2026-02"))).toBe(false)
      expect(days.every((day) => day.endsWith(start.slice(6)))).toBe(true)
    }
  })

  test.each([
    ["20260301", "SU,TU"], // a Sunday start
    ["20260303", "SU,TU"], // a Tuesday start
  ])("WKST=SU biweekly with Sunday (%s) is imported", (start, days) => {
    const parsed = parse(
      sp(
        `DTSTART;TZID=America/Sao_Paulo:${start}T100000\r\nDTEND;TZID=America/Sao_Paulo:${start}T110000\r\nRRULE:FREQ=WEEKLY;WKST=SU;INTERVAL=2;BYDAY=${days}`
      )
    )
    expect(parsed.skipped).toEqual([])
    expect(parsed.events[0]?.recurrence?.byWeekday).toEqual([0, 2])
    expect(parsed.events[0]?.recurrence?.interval).toBe(2)
  })

  test("WKST=MO biweekly with Sunday stays skipped, with the RRULE as written", () => {
    const parsed = parse(
      sp(
        "DTSTART;TZID=America/Sao_Paulo:20260301T100000\r\nDTEND;TZID=America/Sao_Paulo:20260301T110000\r\nRRULE:FREQ=WEEKLY;WKST=MO;INTERVAL=2;BYDAY=SU,TU"
      )
    )
    expect(parsed.events).toEqual([])
    expect(parsed.skipped[0]?.reason).toBe("recurrence_mismatch")
    expect(parsed.skipped[0]?.detail).toContain(
      "FREQ=WEEKLY;WKST=MO;INTERVAL=2;BYDAY=SU,TU"
    )
  })

  test("the skip detail prints WKST by name", () => {
    const parsed = parse(
      sp(
        "DTSTART;TZID=America/Sao_Paulo:20260303T100000\r\nDTEND;TZID=America/Sao_Paulo:20260303T110000\r\nRRULE:FREQ=WEEKLY;WKST=SU;BYHOUR=9"
      )
    )
    expect(parsed.skipped[0]?.detail).toContain("WKST=SU")
  })

  test("a start inside a DST gap keeps its wall-clock length", () => {
    // Sao Paulo skipped 00:00-01:00 on 2015-10-18
    const parsed = parse(
      sp(
        "DTSTART;TZID=America/Sao_Paulo:20151018T003000\r\nDTEND;TZID=America/Sao_Paulo:20151018T010000"
      )
    )
    expect(parsed.skipped).toEqual([])
    const [event] = parsed.events
    expect(event && span(event)).toEqual([
      "2015-10-18T03:30:00.000Z",
      "2015-10-18T04:00:00.000Z",
    ])
  })
})

describe("edge cases", () => {
  test("all-day DTEND equal to DTSTART lasts one day; DURATION and missing DTEND", () => {
    const parsed = parse(
      wrap([
        "UID:a@x\r\nDTSTART;VALUE=DATE:20260301\r\nDTEND;VALUE=DATE:20260301\r\nSUMMARY:Same",
        "UID:b@x\r\nDTSTART;VALUE=DATE:20260301\r\nSUMMARY:NoEnd",
        "UID:c@x\r\nDTSTART;VALUE=DATE:20260301\r\nDURATION:P3D\r\nSUMMARY:Dur",
        "UID:d@x\r\nDTSTART:20260301T100000Z\r\nDURATION:PT1H30M\r\nSUMMARY:TimedDur",
        "UID:e@x\r\nDTSTART:20260301T100000Z\r\nSUMMARY:TimedNoEnd",
      ])
    )
    expect(parsed.events.map((event) => [event.title, ...span(event)])).toEqual(
      [
        ["Same", "2026-03-01T00:00:00.000Z", "2026-03-02T00:00:00.000Z"],
        ["NoEnd", "2026-03-01T00:00:00.000Z", "2026-03-02T00:00:00.000Z"],
        ["Dur", "2026-03-01T00:00:00.000Z", "2026-03-04T00:00:00.000Z"],
        ["TimedDur", "2026-03-01T10:00:00.000Z", "2026-03-01T11:30:00.000Z"],
        ["TimedNoEnd", "2026-03-01T10:00:00.000Z", "2026-03-01T10:15:00.000Z"],
      ]
    )
    expect(parsed.adjustments.durationExtended).toBe(1)
  })

  test("end before start, a bad date or no DTSTART is invalid_time", () => {
    const parsed = parse(
      wrap([
        "UID:a@x\r\nDTSTART:20260301T110000Z\r\nDTEND:20260301T100000Z\r\nSUMMARY:Backwards",
        "UID:b@x\r\nDTSTART:20261301T110000Z\r\nSUMMARY:BadMonth",
        "UID:c@x\r\nSUMMARY:NoStart",
        "UID:d@x\r\nDTSTART:garbage\r\nSUMMARY:Garbage",
      ])
    )
    expect(parsed.events).toEqual([])
    expect(parsed.skipped.map((item) => [item.title, item.reason])).toEqual([
      ["Backwards", "invalid_time"],
      ["BadMonth", "invalid_time"],
      ["NoStart", "invalid_time"],
      ["Garbage", "invalid_time"],
    ])
    expect(parsed.skipped[0]?.start).toBe("2026-03-01T11:00:00.000Z")
    expect(parsed.skipped[2]?.start).toBeNull()
  })

  test("an event without UID gets a stable synthesized key", () => {
    const text = wrap([
      "DTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:Nameless",
    ])
    const [first] = parse(text).events
    const [second] = parse(text).events
    expect(first?.key).toMatch(/^nouid:[0-9a-f]{20}$/)
    expect(second?.key).toBe(first?.key)
  })

  test("duplicate UIDs keep the first and key the others by position", () => {
    const parsed = parse(
      wrap([
        "UID:dup@x\r\nDTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:One",
        "UID:dup@x\r\nDTSTART:20260302T100000Z\r\nDTEND:20260302T110000Z\r\nSUMMARY:Two",
      ])
    )
    expect(parsed.events.map((event) => [event.key, event.title])).toEqual([
      ["dup@x", "One"],
      ["dup@x#1", "Two"],
    ])
  })

  test("two overrides of the same occurrence keep the newest", () => {
    const base =
      "UID:s@x\r\nDTSTART:20260302T100000Z\r\nDTEND:20260302T110000Z\r\nRRULE:FREQ=DAILY;COUNT=3\r\nSUMMARY:S"
    const parsed = parse(wrap([override(2, "New"), base, override(1, "Old")]))
    expect(parsed.events).toHaveLength(1)
    expect(parsed.events[0]?.overrides.map((item) => item.title)).toEqual([
      "New",
    ])
  })

  test("a cancelled series master is counted; its edited occurrence survives", () => {
    const parsed = parse(
      wrap([
        "UID:s@x\r\nDTSTART:20260302T100000Z\r\nDTEND:20260302T110000Z\r\nRRULE:FREQ=DAILY;COUNT=3\r\nSTATUS:CANCELLED\r\nSUMMARY:S",
        "UID:s@x\r\nRECURRENCE-ID:20260303T100000Z\r\nDTSTART:20260303T120000Z\r\nDTEND:20260303T130000Z\r\nSUMMARY:Edited",
        "UID:s@x\r\nRECURRENCE-ID:20260304T100000Z\r\nDTSTART:20260304T100000Z\r\nDTEND:20260304T110000Z\r\nSTATUS:CANCELLED\r\nSUMMARY:Gone",
      ])
    )
    expect(parsed.cancelled).toBe(2)
    expect(parsed.events.map((event) => event.key)).toEqual([
      "s@x#2026-03-03T10:00:00.000Z",
    ])
  })

  test("an override that is not an occurrence becomes a single", () => {
    const parsed = parse(
      wrap([
        "UID:s@x\r\nDTSTART:20260302T100000Z\r\nDTEND:20260302T110000Z\r\nRRULE:FREQ=DAILY;COUNT=2\r\nSUMMARY:S",
        "UID:s@x\r\nRECURRENCE-ID:20260310T100000Z\r\nDTSTART:20260310T100000Z\r\nDTEND:20260310T110000Z\r\nSUMMARY:Stray",
      ])
    )
    expect(
      parsed.events.map((event) => [event.key, event.overrides.length])
    ).toEqual([
      ["s@x", 0],
      ["s@x#2026-03-10T10:00:00.000Z", 0],
    ])
  })

  test("a broken line only costs that event", () => {
    const text = wrap([
      "UID:ok@x\r\nDTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:Fine",
      "UID:bad@x\r\nthis line has no colon\r\nSUMMARY:Broken",
    ])
    const parsed = parse(text)
    expect(parsed.events.map((event) => event.title)).toEqual(["Fine"])
    expect(parsed.skipped).toEqual([
      {
        title: "Broken",
        start: null,
        reason: "invalid_time",
        detail: "unreadable event",
      },
    ])
  })

  test("HTML descriptions: links, lists, entities", () => {
    const text = wrap([
      "UID:h@x\r\nDTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:H\r\nDESCRIPTION:" +
        '<p>Ol&aacute; &amp; bem-vindo&nbsp;&#33;</p><a href="https://zoom.us/j/9">Entrar</a><br><br><br><br><br>fim &lt;3',
    ])
    const [event] = parse(text).events
    // unknown entities (&aacute;) stay as they are rather than guessing
    expect(event?.description).toBe(
      "Ol&aacute; & bem-vindo !\nEntrar (https://zoom.us/j/9)\n\nfim <3"
    )
    expect(event?.links).toEqual(["https://zoom.us/j/9"])
  })
})

describe("whole file", () => {
  test("CRLF and LF files give the same result", () => {
    const lf = parse(FIXTURE.replaceAll("\r\n", "\n"))
    expect(JSON.stringify(lf)).toBe(JSON.stringify(calendar))
  })

  test("garbage is INVALID_ICS and never throws", () => {
    for (const text of [
      "",
      "hello world",
      "BEGIN:VEVENT\r\nEND:VEVENT",
      "BEGIN:VCALENDAR\r\nnot a property\r\nEND:VCALENDAR",
      "\u0000\u0001\u0002",
      "BEGIN:VCALENDAR",
      // cut off in the middle of an event
      "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART:20260301T100000Z",
    ]) {
      const result = parseIcs(text, OPTIONS)
      expect(result).toEqual({ ok: false, reason: "INVALID_ICS" })
    }
  })

  test("an empty calendar is ok with no events", () => {
    expect(
      parseIcs("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n", OPTIONS)
    ).toEqual({
      ok: true,
      calendar: {
        name: null,
        timeZone: null,
        events: [],
        skipped: [],
        cancelled: 0,
        adjustments: {
          titleTruncated: 0,
          descriptionTruncated: 0,
          linksDropped: 0,
          durationExtended: 0,
        },
      },
    })
  })

  test("a leading BOM is ignored", () => {
    expect(parse(`﻿${FIXTURE}`).events).toHaveLength(calendar.events.length)
  })

  test("more than the maximum number of events is TOO_MANY_EVENTS", () => {
    const body =
      "DTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:E"
    const events = Array.from(
      { length: MAXIMUM_IMPORT_EVENTS + 1 },
      (_, index) => `UID:e${index}@x\r\n${body}`
    )
    expect(parseIcs(wrap(events), OPTIONS)).toEqual({
      ok: false,
      reason: "TOO_MANY_EVENTS",
    })
  })

  test("every VEVENT of the export is accounted for exactly once", () => {
    const total = (FIXTURE.match(/^BEGIN:VEVENT\r$/gm) ?? []).length
    const overrides = calendar.events.reduce(
      (sum, event) => sum + event.overrides.length,
      0
    )
    // cancelled occurrences of a kept series live on as exdates
    const cancelledAsExdate = 1
    expect(total).toBe(32)
    expect(
      calendar.events.length +
        overrides +
        calendar.skipped.length +
        calendar.cancelled +
        cancelledAsExdate
    ).toBe(total)
    // keys are unique, so nothing was merged by accident
    const keys = calendar.events.map((event) => event.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  test("parses thousands of events in a reasonable time", () => {
    const parts = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "X-WR-CALNAME:Perf",
      "X-WR-TIMEZONE:America/Sao_Paulo",
    ]
    const count = 5000
    for (let index = 0; index < count; index++) {
      const day = String(1 + (index % 28)).padStart(2, "0")
      const month = String(1 + (index % 12)).padStart(2, "0")
      parts.push(
        "BEGIN:VEVENT",
        `UID:perf${index}@x`,
        `DTSTART;TZID=America/Sao_Paulo:2026${month}${day}T100000`,
        `DTEND;TZID=America/Sao_Paulo:2026${month}${day}T110000`,
        `SUMMARY:Evento ${index}`,
        `DESCRIPTION:<b>x</b><br>linha ${index} https://zoom.us/j/${index}`
      )
      // 1 in 50 repeats daily (about 100 series, ~1 ms each to verify)
      if (index % 50 === 0) parts.push("RRULE:FREQ=DAILY;COUNT=200")
      parts.push("END:VEVENT")
    }
    parts.push("END:VCALENDAR")
    const started = performance.now()
    const parsed = parse(parts.join("\r\n"))
    const elapsed = performance.now() - started
    expect(parsed.events).toHaveLength(count)
    expect(parsed.skipped).toEqual([])
    expect(elapsed).toBeLessThan(8000)
  })
})
