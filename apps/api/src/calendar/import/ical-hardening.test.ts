import { describe, expect, test } from "bun:test"

import { expandSeries } from "../recurrence"
import { EVENT_DESCRIPTION_MAX } from "../shared"
import { parseIcs } from "./ical"
import { htmlToText, stripConferenceBlock } from "./ical-text"
import type { ParsedCalendar } from "./types"

const OPTIONS = { fallbackTimeZone: "America/Sao_Paulo" }

function parse(text: string): ParsedCalendar {
  const result = parseIcs(text, OPTIONS)
  if (!result.ok) throw new Error(`parse failed: ${result.reason}`)
  return result.calendar
}

function wrap(events: string[]) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    ...events.map((body) => `BEGIN:VEVENT\r\n${body}\r\nEND:VEVENT`),
    "END:VCALENDAR",
    "",
  ].join("\r\n")
}

function timed(fn: () => unknown) {
  const started = performance.now()
  fn()
  return performance.now() - started
}

describe("plain-text descriptions", () => {
  test("angle-bracket names and e-mails are text, newlines stay", () => {
    expect(htmlToText("Participantes: <Maria Silva>\nPauta: orçamento")).toBe(
      "Participantes: <Maria Silva>\nPauta: orçamento"
    )
    expect(htmlToText("Contato <joao@empresa.com>\nOk &amp; fim")).toBe(
      "Contato <joao@empresa.com>\nOk &amp; fim"
    )
  })

  test("only known tags are stripped in HTML", () => {
    expect(
      htmlToText("<DIV>a</DIV><span class='x'>b</span><br/>c <Maria>")
    ).toBe("a\nb\nc <Maria>")
    expect(
      htmlToText("<p>Ol&aacute; &Eacute;&ccedil;&atilde;o &rsquo;&hellip;</p>")
    ).toBe("Olá Éção ’…")
    expect(htmlToText("<b>x</b> &#233; &#xE9;")).toBe("x é é")
  })

  test("through the parser", () => {
    const text = wrap([
      "UID:p@x\r\nDTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:P\r\nDESCRIPTION:Participantes: <Maria Silva>\\nPauta: orçamento",
    ])
    expect(parse(text).events[0]?.description).toBe(
      "Participantes: <Maria Silva>\nPauta: orçamento"
    )
  })
})

describe("text scans stay linear", () => {
  const cases: Record<string, string> = {
    "<a ": "<a ".repeat(135_000),
    '<a href="x">': '<a href="x">'.repeat(34_000),
    "<": "<".repeat(400_000),
    "<b ": "<b ".repeat(135_000),
  }
  for (const [name, input] of Object.entries(cases)) {
    test(`${name} x many`, () => {
      expect(timed(() => htmlToText(input.slice(0, 400_000)))).toBeLessThan(200)
    })
    test(`${name} x many through the parser`, () => {
      const text = wrap([
        `UID:d@x\r\nDTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:D\r\nDESCRIPTION:${input.slice(0, 400_000)}`,
      ])
      let truncated = 0
      const elapsed = timed(() => {
        const result = parseIcs(text, OPTIONS)
        if (result.ok)
          truncated = result.calendar.adjustments.descriptionTruncated
      })
      expect(elapsed).toBeLessThan(400)
      expect(truncated).toBe(1)
    })
  }

  test("a huge description is cut and counted once", () => {
    const text = wrap([
      `UID:d@x\r\nDTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:D\r\nDESCRIPTION:${"x".repeat(EVENT_DESCRIPTION_MAX * 10)}`,
    ])
    const calendar = parse(text)
    expect(calendar.events[0]?.description?.length).toBe(EVENT_DESCRIPTION_MAX)
    expect(calendar.adjustments.descriptionTruncated).toBe(1)
  })
})

describe("conference block", () => {
  test("an unclosed rule line keeps the rest of the text", () => {
    const text =
      "Pauta\n-::~:~::~:~:~::-\nMais\nhttps://meet.google.com/abc-defg-hij\nFim"
    const result = stripConferenceBlock(text)
    expect(result.text).toContain("Mais")
    expect(result.text).toContain("Fim")
    expect(result.meetLink).toBe("https://meet.google.com/abc-defg-hij")
  })

  test("a closed block is still removed", () => {
    const rule = "-::~:~::~:~:~::-"
    const result = stripConferenceBlock(
      `Pauta\n${rule}\nhttps://meet.google.com/abc-defg-hij\nBoilerplate\n${rule}\nFim`
    )
    expect(result.text).toBe("Pauta\nFim")
    expect(result.meetLink).toBe("https://meet.google.com/abc-defg-hij")
  })
})

describe("salvage", () => {
  test("20k unclosed BEGIN:VEVENT lines return quickly", () => {
    const text = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBAD LINE\r\n${"BEGIN:VEVENT\r\n".repeat(20_000)}END:VCALENDAR\r\n`
    const elapsed = timed(() => parseIcs(text, OPTIONS))
    expect(elapsed).toBeLessThan(200)
  })

  test("a broken event does not take the good ones with it", () => {
    const text = wrap([
      "UID:ok@x\r\nDTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:Ok",
      "UID:bad@x\r\nthis line is broken\r\nSUMMARY:Bad",
    ])
    const calendar = parse(text)
    expect(calendar.events.map((event) => event.title)).toEqual(["Ok"])
    expect(calendar.skipped).toHaveLength(1)
  })
})

describe("times", () => {
  test("a DST-gap event keeps its wall length", () => {
    const text = wrap([
      "UID:g@x\r\nDTSTART;TZID=America/New_York:20260308T020000\r\nDTEND;TZID=America/New_York:20260308T030000\r\nSUMMARY:Gap",
    ])
    const [event] = parse(text).events
    expect(event.endsAt.getTime() - event.startsAt.getTime()).toBe(
      60 * 60 * 1000
    )
  })
})

describe("UNTIL as an instant", () => {
  test("Tokyo daily 20:00 with UNTIL=20260603T023000Z keeps the series", () => {
    const text = wrap([
      "UID:t@x\r\nDTSTART;TZID=Asia/Tokyo:20260601T200000\r\nDTEND;TZID=Asia/Tokyo:20260601T210000\r\nSUMMARY:T\r\nRRULE:FREQ=DAILY;UNTIL=20260603T023000Z",
    ])
    const calendar = parse(text)
    expect(calendar.skipped).toEqual([])
    const event = calendar.events[0]
    expect(event.recurrence).toMatchObject({
      ends: { kind: "until", date: "2026-06-02" },
    })
  })

  test("an UNTIL before the second occurrence ends on the start day", () => {
    const text = wrap([
      "UID:t2@x\r\nDTSTART;TZID=Asia/Tokyo:20260601T200000\r\nDTEND;TZID=Asia/Tokyo:20260601T210000\r\nSUMMARY:T\r\nRRULE:FREQ=DAILY;UNTIL=20260602T010000Z",
    ])
    const calendar = parse(text)
    expect(calendar.skipped).toEqual([])
    expect(calendar.events[0].recurrence).toMatchObject({
      ends: { kind: "until", date: "2026-06-01" },
    })
  })
})

describe("keys", () => {
  test("UID-less events with the same start and title get distinct keys", () => {
    const text = wrap([
      "DTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:Same",
      "DTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:Same",
      "DTSTART:20260301T100000Z\r\nDTEND:20260301T120000Z\r\nSUMMARY:Same",
    ])
    const keys = parse(text).events.map((event) => event.key)
    expect(keys).toHaveLength(3)
    expect(new Set(keys).size).toBe(3)
  })

  test("long UIDs become a stable hash, overrides included", () => {
    const uid = `${"u".repeat(300)}@x`
    const body = (extra: string) =>
      `UID:${uid}\r\nDTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:L\r\n${extra}`
    const text = wrap([
      body("RRULE:FREQ=DAILY;COUNT=3"),
      body("RECURRENCE-ID:20260302T100000Z").replace(
        "20260301T100000Z\r\nDTEND:20260301T110000Z",
        "20260302T120000Z\r\nDTEND:20260302T130000Z"
      ),
    ])
    const first = parse(text)
    const again = parse(text)
    const event = first.events[0]
    expect(event.key.startsWith("uidhash:")).toBe(true)
    expect(event.key.length).toBeLessThanOrEqual(200)
    expect(event.overrides).toHaveLength(1)
    expect(event.overrides[0].key.startsWith("uidhash:")).toBe(true)
    expect(event.overrides[0].key).not.toBe(event.key)
    expect(again.events[0].key).toBe(event.key)
  })
})

describe("all-day EXDATE on a timed series", () => {
  test("keeps an occurrence that started the evening before", () => {
    const text = wrap([
      "UID:e@x\r\nDTSTART;TZID=America/Sao_Paulo:20260301T220000\r\nDTEND;TZID=America/Sao_Paulo:20260302T020000\r\nSUMMARY:Night\r\nRRULE:FREQ=DAILY;COUNT=5\r\nEXDATE;VALUE=DATE:20260302",
    ])
    const event = parse(text).events[0]
    expect(event.exdates.map((date) => date.toISOString())).toEqual([
      "2026-03-03T01:00:00.000Z",
    ])
    expect(event.recurrence).toBeDefined()
    expect(expandSeries).toBeDefined()
  })
})

describe("verification cost", () => {
  test("2k daily series", () => {
    const events: string[] = []
    for (let index = 0; index < 2000; index++) {
      events.push(
        `UID:s${index}@x\r\nDTSTART:20260301T100000Z\r\nDTEND:20260301T110000Z\r\nSUMMARY:S${index}\r\nRRULE:FREQ=DAILY`
      )
    }
    const text = wrap(events)
    const elapsed = timed(() => parse(text))
    console.log(`2k daily series: ${elapsed.toFixed(0)} ms`)
    expect(elapsed).toBeLessThan(5000)
  })
})

function starts(text: string, to: string) {
  const [event] = parse(text).events
  if (!event?.recurrence) throw new Error("expected a series")
  return expandSeries(
    {
      rule: event.recurrence,
      start: event.startsAt,
      end: event.endsAt,
      allDay: event.allDay,
      timeZone: event.timeZone,
    },
    { from: event.startsAt, to: new Date(to) },
    { limit: 10_000 }
  ).map((occurrence) => occurrence.start.toISOString())
}

describe("UNTIL day beyond the verification limits", () => {
  test("daily series ending before a same-day later occurrence", () => {
    const text = wrap([
      "UID:d@x\r\nDTSTART;TZID=America/Sao_Paulo:20200825T123000\r\nDTEND;TZID=America/Sao_Paulo:20200825T133000\r\nSUMMARY:D\r\nRRULE:FREQ=DAILY;UNTIL=20220618T124701Z",
    ])
    expect(starts(text, "2030-01-01T00:00:00Z").at(-1)).toBe(
      "2022-06-17T15:30:00.000Z"
    )
  })

  test("weekly series with a late evening UNTIL", () => {
    const text = wrap([
      "UID:w@x\r\nDTSTART;TZID=America/Sao_Paulo:20150103T220000\r\nDTEND;TZID=America/Sao_Paulo:20150103T230000\r\nSUMMARY:W\r\nRRULE:FREQ=WEEKLY;UNTIL=20220618T235959Z",
    ])
    // Saturday 2022-06-11 22:00 local; 06-18 22:00 local is after the UNTIL
    expect(starts(text, "2030-01-01T00:00:00Z").at(-1)).toBe(
      "2022-06-12T01:00:00.000Z"
    )
  })

  test("an all-day yearly series with a far UNTIL", () => {
    const text = wrap([
      "UID:y@x\r\nDTSTART;VALUE=DATE:20100301\r\nDTEND;VALUE=DATE:20100302\r\nSUMMARY:Y\r\nRRULE:FREQ=YEARLY;UNTIL=20330301",
    ])
    const all = starts(text, "2040-01-01T00:00:00Z")
    expect(all).toHaveLength(24)
    expect(all.at(-1)).toBe("2033-03-01T00:00:00.000Z")
  })

  test("the sign of an ordinal BYDAY survives in the skip detail", () => {
    const text = wrap([
      "UID:o@x\r\nDTSTART;TZID=America/Sao_Paulo:20260102T100000\r\nDTEND;TZID=America/Sao_Paulo:20260102T110000\r\nSUMMARY:O\r\nRRULE:FREQ=MONTHLY;BYDAY=-2FR",
    ])
    expect(parse(text).skipped[0]?.detail).toContain("BYDAY=-2FR")
  })
})
