import { describe, expect, test } from "bun:test"

import type { RecurrenceRule } from "api/calendar-recurrence"

import type { Calendar, CalendarEvent } from "@/lib/calendar/types"

import type { ExportDay, ExportDocument, ExportEntry } from "./document"
import { buildExportDocument, countExportEvents } from "./model"
import { DEFAULT_EXPORT_PREFERENCES, type ExportOptions } from "./options"
import { inZone, NEW_YORK, SAO_PAULO } from "./test-zone"

/** A test that runs in São Paulo unless told otherwise (no DST in 2026). */
function zoned(name: string, run: () => void, zone = SAO_PAULO) {
  test(name, () => inZone(zone, run))
}

function calendar(id: string, name: string, patch: Partial<Calendar> = {}) {
  return {
    id,
    name,
    color: "blue",
    visibility: "shared",
    kind: "standard",
    isMine: true,
    hidden: false,
    canEdit: true,
    canDelete: true,
    access: "write",
    ...patch,
  } as Calendar
}

const GERAL = () => calendar("geral", "Geral")
const SO_EU = () =>
  calendar("so-eu", "Só eu", { visibility: "private", color: "green" })
const FERIADOS = () =>
  calendar("feriados", "Feriados no Brasil", {
    kind: "holidays",
    color: "red",
    canEdit: false,
    access: "read",
  })

let counter = 0

function event(
  start: Date,
  end: Date,
  patch: Partial<CalendarEvent> = {}
): CalendarEvent {
  counter += 1
  const id = patch.id ?? `evt-${counter}`
  return {
    id,
    eventId: id,
    calendarId: "geral",
    title: `Evento ${counter}`,
    description: null,
    allDay: false,
    links: [],
    start,
    end,
    createdBy: { id: "u1", name: "Ana" },
    canEdit: true,
    canDelete: true,
    series: null,
    ...patch,
  }
}

/** All-day over the inclusive days, in the app's convention (end exclusive). */
function allDay(
  first: [number, number, number],
  last: [number, number, number],
  patch: Partial<CalendarEvent> = {}
) {
  return event(
    new Date(first[0], first[1] - 1, first[2]),
    new Date(last[0], last[1] - 1, last[2] + 1),
    { allDay: true, ...patch }
  )
}

/** A timed event on a day of December 2026 unless the date says otherwise. */
function at(
  day: number,
  from: [number, number],
  to: [number, number],
  patch: Partial<CalendarEvent> = {}
) {
  return event(
    new Date(2026, 11, day, ...from),
    new Date(2026, 11, day, ...to),
    patch
  )
}

function options(patch: Partial<ExportOptions> = {}): ExportOptions {
  return {
    ...DEFAULT_EXPORT_PREFERENCES,
    fields: [...DEFAULT_EXPORT_PREFERENCES.fields],
    period: { preset: "custom", from: "2026-12-01", to: "2026-12-31" },
    calendarIds: ["geral"],
    ...patch,
  }
}

function build(
  events: CalendarEvent[],
  patch: Partial<ExportOptions> = {},
  calendars: Calendar[] = [GERAL(), SO_EU(), FERIADOS()]
): ExportDocument {
  return buildExportDocument({
    events,
    calendars,
    options: options(patch),
    spaceName: "Muller",
    now: new Date(2026, 11, 5, 11, 30),
  })
}

function days(doc: ExportDocument): ExportDay[] {
  return doc.sections.flatMap((section) => section.days)
}

function entries(doc: ExportDocument): ExportEntry[] {
  return days(doc).flatMap((day) => day.entries)
}

function titles(doc: ExportDocument): string[] {
  return entries(doc).map((entry) => entry.title)
}

describe("document header", () => {
  zoned("fills the labels", () => {
    const doc = build([at(7, [9, 0], [10, 30])])
    expect(doc.format).toBe("pdf")
    expect(doc.layout).toBe("agenda")
    expect(doc.orientation).toBe("portrait")
    expect(doc.title).toBe("Agenda de Muller")
    expect(doc.periodLabel).toBe("1 a 31 de dezembro de 2026")
    expect(doc.calendarsLabel).toBe("Geral")
    // The zone's name comes from the engine's ICU data; only its shape is ours.
    expect(doc.generatedLabel).toMatch(
      /^Gerado em 5 de dezembro de 2026 às 11:30 · Horário .*Brasília$/
    )
    expect(doc.countLabel).toBe("1 evento")
    expect(doc.isEmpty).toBe(false)
    expect(doc.emptyMessage).toBe("Nenhum evento neste período.")
  })

  zoned("another zone is named by its own generic name", () => {
    inZone(NEW_YORK, () => {
      const doc = build([])
      expect(doc.generatedLabel).toMatch(
        /^Gerado em 5 de dezembro de 2026 às 11:30 · Horário .*Leste/
      )
    })
  })

  zoned("a space name with stray spaces, or none", () => {
    const named = buildExportDocument({
      events: [],
      calendars: [GERAL()],
      options: options(),
      spaceName: "  Família  ",
      now: new Date(2026, 11, 5),
    })
    expect(named.title).toBe("Agenda de Família")
    const unnamed = buildExportDocument({
      events: [],
      calendars: [GERAL()],
      options: options(),
      spaceName: "   ",
      now: new Date(2026, 11, 5),
    })
    expect(unnamed.title).toBe("Agenda")
  })

  zoned("fields come in EXPORT_FIELDS order, headers cover every field", () => {
    const doc = build([], { fields: ["createdBy", "title", "time"] })
    expect(doc.fields).toEqual(["time", "title", "createdBy"])
    expect(doc.headers).toEqual({
      time: "Horário",
      title: "Título",
      calendar: "Calendário",
      description: "Descrição",
      links: "Links",
      repeat: "Repetição",
      duration: "Duração",
      createdBy: "Criado por",
    })
  })

  zoned("format, layout and orientation follow the options", () => {
    const doc = build([], {
      format: "docx",
      layout: "table",
      orientation: "landscape",
    })
    expect([doc.format, doc.layout, doc.orientation]).toEqual([
      "docx",
      "table",
      "landscape",
    ])
  })
})

const allCalendars = () => [GERAL(), SO_EU(), FERIADOS()]

describe("calendarsLabel", () => {
  zoned("every visible calendar", () => {
    expect(
      build([], { calendarIds: ["geral", "so-eu", "feriados"] }, allCalendars())
        .calendarsLabel
    ).toBe("Todos os calendários")
  })

  zoned("hidden calendars do not count against 'all'", () => {
    const calendars = [
      GERAL(),
      SO_EU(),
      calendar("x", "Oculto", { hidden: true }),
    ]
    expect(
      build([], { calendarIds: ["geral", "so-eu"] }, calendars).calendarsLabel
    ).toBe("Todos os calendários")
    // Choosing the hidden one too is still everything.
    expect(
      build([], { calendarIds: ["geral", "so-eu", "x"] }, calendars)
        .calendarsLabel
    ).toBe("Todos os calendários")
    // But swapping a visible one for the hidden one is not.
    expect(
      build([], { calendarIds: ["geral", "x"] }, calendars).calendarsLabel
    ).toBe("Geral e Oculto")
  })

  zoned("names the chosen ones in sidebar order", () => {
    const doc = build([], { calendarIds: ["feriados", "geral", "so-eu"] }, [
      GERAL(),
      SO_EU(),
      FERIADOS(),
      calendar("d", "Outro"),
    ])
    expect(doc.calendarsLabel).toBe("Geral, Só eu e Feriados no Brasil")
  })

  zoned("two and one", () => {
    expect(
      build([], { calendarIds: ["so-eu", "geral"] }, allCalendars())
        .calendarsLabel
    ).toBe("Geral e Só eu")
    expect(
      build([], { calendarIds: ["so-eu"] }, allCalendars()).calendarsLabel
    ).toBe("Só eu")
  })

  zoned("more than four are counted", () => {
    const many = ["a", "b", "c", "d", "e", "f"].map((id) =>
      calendar(id, id.toUpperCase())
    )
    expect(
      build([], { calendarIds: ["a", "b", "c", "d"] }, many).calendarsLabel
    ).toBe("A, B, C e D")
    expect(
      build([], { calendarIds: ["a", "b", "c", "d", "e"] }, many).calendarsLabel
    ).toBe("5 calendários")
  })
})

describe("one timed event", () => {
  zoned("a same-day event", () => {
    const doc = build([
      at(7, [9, 0], [10, 30], {
        id: "e1",
        title: "Reunião",
        description: "  Pauta do mês  ",
        links: [
          "https://meet.google.com/abc-defg-hij",
          "https://exemplo.com.br/x",
        ],
        series: {
          id: "s1",
          rule: {
            freq: "weekly",
            interval: 1,
            byWeekday: [1],
            ends: { kind: "never" },
          },
          timeZone: null,
          occurrence: new Date(2026, 11, 7, 9),
          isFirst: false,
          isOverride: false,
        },
      }),
    ])
    const [entry] = entries(doc)
    expect(entry).toEqual({
      key: "e1@2026-12-07",
      calendarId: "geral",
      timeLabel: "09:00 – 10:30",
      timeShort: "09:00",
      timeShortEnd: "10:30",
      dateLabel: "seg., 07/12/2026",
      allDay: false,
      continuation: null,
      title: "Reunião",
      description: "Pauta do mês",
      links: [
        "https://meet.google.com/abc-defg-hij",
        "https://exemplo.com.br/x",
      ],
      linkLabels: ["Google Meet", "exemplo.com.br"],
      calendarName: "Geral",
      repeat: "Toda segunda",
      duration: "1 h 30 min",
      createdBy: "Ana",
      startCell: "2026-12-07T09:00",
      endCell: "2026-12-07T10:30",
    })
    expect(days(doc)).toHaveLength(1)
    expect(days(doc)[0]).toMatchObject({
      key: "2026-12-07",
      heading: "Segunda-feira, 7 de dezembro",
      shortDate: "07/12/2026",
      isToday: false,
      isWeekend: false,
    })
  })

  zoned("no series, no repeat; no author, no createdBy", () => {
    const [entry] = entries(
      build([at(7, [9, 0], [10, 0], { createdBy: null })])
    )
    expect(entry?.repeat).toBeNull()
    expect(entry?.createdBy).toBeNull()
  })

  zoned("titles keep emoji and length; an empty one is named", () => {
    const long = "A".repeat(500)
    const doc = build([
      at(7, [9, 0], [10, 0], { title: "🎉 Festa 🎂" }),
      at(7, [11, 0], [12, 0], { title: long }),
      at(7, [13, 0], [14, 0], { title: "   " }),
    ])
    expect(titles(doc)).toEqual(["🎉 Festa 🎂", long, "Sem título"])
  })

  zoned("description: trimmed, and null when blank", () => {
    const doc = build([
      at(7, [9, 0], [10, 0], { description: " \n\t  " }),
      at(7, [10, 0], [11, 0], { description: "" }),
      at(7, [11, 0], [12, 0], { description: null }),
      at(7, [12, 0], [13, 0], { description: "linha 1\n\nlinha 2\n" }),
    ])
    expect(entries(doc).map((entry) => entry.description)).toEqual([
      null,
      null,
      null,
      "linha 1\n\nlinha 2",
    ])
  })

  zoned("links: none and the maximum of five", () => {
    const five = Array.from({ length: 5 }, (_, i) => `https://site${i}.com/p`)
    const doc = build([
      at(7, [9, 0], [10, 0]),
      at(7, [10, 0], [11, 0], { links: five }),
    ])
    const [none, many] = entries(doc)
    expect(none?.links).toEqual([])
    expect(none?.linkLabels).toEqual([])
    expect(many?.links).toEqual(five)
    expect(many?.linkLabels).toEqual(five.map((_, i) => `site${i}.com`))
  })

  zoned("a zero-length event is listed once, with its time", () => {
    const [entry] = entries(build([at(7, [9, 0], [9, 0])]))
    expect(entry?.timeLabel).toBe("09:00 – 09:00")
    expect(entry?.duration).toBe("0 min")
    expect(entry?.continuation).toBeNull()
  })
})

const trip = () => allDay([2026, 11, 30], [2026, 12, 2], { id: "trip" })

describe("all-day events", () => {
  zoned("one day", () => {
    const [entry] = entries(build([allDay([2026, 12, 7], [2026, 12, 7])]))
    expect(entry).toMatchObject({
      timeLabel: "Dia inteiro",
      timeShort: "Dia inteiro",
      timeShortEnd: null,
      allDay: true,
      duration: "1 dia",
      continuation: null,
      startCell: "2026-12-07",
      endCell: "2026-12-07",
    })
  })

  zoned("three days are listed on each, counted over the whole event", () => {
    const doc = build([allDay([2026, 12, 7], [2026, 12, 9], { id: "tri" })])
    expect(days(doc).map((day) => day.key)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
    ])
    expect(entries(doc).map((entry) => entry.continuation)).toEqual([
      "Dia 1 de 3",
      "Dia 2 de 3",
      "Dia 3 de 3",
    ])
    expect(entries(doc).map((entry) => entry.key)).toEqual([
      "tri@2026-12-07",
      "tri@2026-12-08",
      "tri@2026-12-09",
    ])
    for (const entry of entries(doc)) {
      expect(entry.duration).toBe("3 dias")
      expect(entry.startCell).toBe("2026-12-07")
      expect(entry.endCell).toBe("2026-12-09")
      expect(entry.timeLabel).toBe("Dia inteiro")
    }
    expect(doc.countLabel).toBe("1 evento")
  })

  zoned("partly before the period: numbers still count the whole event", () => {
    const from1 = build([trip()], {
      period: { preset: "custom", from: "2026-12-01", to: "2026-12-31" },
    })
    expect(entries(from1).map((entry) => entry.continuation)).toEqual([
      "Dia 2 de 3",
      "Dia 3 de 3",
    ])

    const from2 = build([trip()], {
      period: { preset: "custom", from: "2026-12-02", to: "2026-12-31" },
    })
    expect(entries(from2).map((entry) => entry.continuation)).toEqual([
      "Dia 3 de 3",
    ])
    expect(from2.countLabel).toBe("1 evento")
  })

  zoned("partly after the period", () => {
    const doc = build([allDay([2026, 12, 30], [2027, 1, 2], { id: "ny" })])
    expect(entries(doc).map((entry) => entry.continuation)).toEqual([
      "Dia 1 de 4",
      "Dia 2 de 4",
    ])
    expect(entries(doc)[0]?.endCell).toBe("2027-01-02")
  })

  zoned("one that ended the day before the period is out", () => {
    const doc = build([allDay([2026, 11, 28], [2026, 11, 30])])
    expect(doc.isEmpty).toBe(true)
  })

  zoned("one starting the day after the period is out", () => {
    const doc = build([allDay([2027, 1, 1], [2027, 1, 3])])
    expect(doc.isEmpty).toBe(true)
  })
})

describe("events across midnight", () => {
  zoned("two days: from and until", () => {
    const doc = build([
      event(new Date(2026, 11, 7, 22, 0), new Date(2026, 11, 8, 2, 0), {
        id: "noite",
      }),
    ])
    const [first, last] = entries(doc)
    expect(first).toMatchObject({
      timeLabel: "A partir de 22:00",
      timeShort: "22:00",
      timeShortEnd: null,
      continuation: "Dia 1 de 2",
      duration: "4 h",
      startCell: "2026-12-07T22:00",
      endCell: "2026-12-08T02:00",
    })
    expect(last).toMatchObject({
      timeLabel: "Até 02:00",
      timeShort: "Até 02:00",
      continuation: "Dia 2 de 2",
    })
    expect(days(doc).map((day) => day.key)).toEqual([
      "2026-12-07",
      "2026-12-08",
    ])
    expect(doc.countLabel).toBe("1 evento")
  })

  zoned("three days: the middle one is the whole day", () => {
    const doc = build([
      event(new Date(2026, 11, 7, 20, 0), new Date(2026, 11, 9, 8, 0)),
    ])
    expect(entries(doc).map((entry) => entry.timeLabel)).toEqual([
      "A partir de 20:00",
      "Dia inteiro",
      "Até 08:00",
    ])
    expect(entries(doc).map((entry) => entry.continuation)).toEqual([
      "Dia 1 de 3",
      "Dia 2 de 3",
      "Dia 3 de 3",
    ])
    expect(entries(doc)[0]?.duration).toBe("1 dia 12 h")
  })

  zoned("ending exactly at midnight stays on its day", () => {
    const doc = build([
      event(new Date(2026, 11, 7, 22, 0), new Date(2026, 11, 8, 0, 0)),
    ])
    expect(days(doc).map((day) => day.key)).toEqual(["2026-12-07"])
    const [entry] = entries(doc)
    expect(entry?.continuation).toBeNull()
    expect(entry?.timeLabel).toBe("22:00 – 00:00")
    expect(entry?.endCell).toBe("2026-12-08T00:00")
  })

  zoned("ending at midnight of the period's first day is out", () => {
    const doc = build([
      event(new Date(2026, 10, 30, 22, 0), new Date(2026, 11, 1, 0, 0)),
    ])
    expect(doc.isEmpty).toBe(true)
  })

  zoned("starting at the exclusive end of the period is out", () => {
    const doc = build([
      event(new Date(2027, 0, 1, 0, 0), new Date(2027, 0, 1, 1, 0)),
    ])
    expect(doc.isEmpty).toBe(true)
  })

  zoned("crossing the period's edges lists only the days inside", () => {
    const doc = build(
      [
        event(new Date(2026, 11, 7, 22, 0), new Date(2026, 11, 9, 8, 0), {
          id: "x",
        }),
      ],
      { period: { preset: "custom", from: "2026-12-08", to: "2026-12-08" } }
    )
    expect(entries(doc).map((entry) => entry.timeLabel)).toEqual([
      "Dia inteiro",
    ])
    expect(entries(doc)[0]?.continuation).toBe("Dia 2 de 3")
  })

  zoned("a multi-day event kept 'first' is listed once, with its range", () => {
    const doc = build(
      [
        event(new Date(2026, 11, 7, 22, 0), new Date(2026, 11, 9, 8, 0), {
          id: "x",
        }),
        allDay([2026, 12, 7], [2026, 12, 9], { id: "y" }),
      ],
      { multiDay: "first" }
    )
    expect(entries(doc)).toHaveLength(2)
    const [timed, whole] = [
      entries(doc).find((entry) => entry.key === "x"),
      entries(doc).find((entry) => entry.key === "y"),
    ]
    expect(timed).toMatchObject({
      key: "x",
      timeLabel: "22:00 – 08:00",
      timeShort: "22:00",
      timeShortEnd: "até 09/12",
      dateLabel: "07/12 – 09/12/2026",
      continuation: null,
    })
    expect(whole).toMatchObject({
      timeLabel: "Dia inteiro",
      timeShortEnd: "até 09/12",
      dateLabel: "07/12 – 09/12/2026",
      continuation: null,
    })
    expect(days(doc).map((day) => day.key)).toEqual(["2026-12-07"])
    expect(doc.countLabel).toBe("2 eventos")
  })

  zoned("'first' puts one that began earlier on the period's first day", () => {
    const doc = build([allDay([2026, 11, 29], [2026, 12, 3], { id: "long" })], {
      multiDay: "first",
      period: { preset: "custom", from: "2026-12-02", to: "2026-12-10" },
    })
    expect(days(doc).map((day) => day.key)).toEqual(["2026-12-02"])
    expect(entries(doc)[0]?.dateLabel).toBe("29/11 – 03/12/2026")
  })

  zoned("'first' across years writes both years", () => {
    const doc = build([allDay([2026, 12, 30], [2027, 1, 2])], {
      multiDay: "first",
    })
    expect(entries(doc)[0]?.dateLabel).toBe("30/12/2026 – 02/01/2027")
  })

  zoned("'first' leaves single-day events as they are", () => {
    const doc = build([at(7, [9, 0], [10, 0], { id: "s" })], {
      multiDay: "first",
    })
    expect(entries(doc)[0]).toMatchObject({
      key: "s",
      timeShortEnd: "10:00",
      dateLabel: "seg., 07/12/2026",
    })
  })
})

describe("what is included", () => {
  zoned("events of unchosen calendars are left out", () => {
    const doc = build(
      [
        at(7, [9, 0], [10, 0], { title: "meu" }),
        at(7, [9, 0], [10, 0], { title: "privado", calendarId: "so-eu" }),
        at(7, [9, 0], [10, 0], { title: "sem calendário", calendarId: "?" }),
      ],
      { calendarIds: ["geral"] }
    )
    expect(titles(doc)).toEqual(["meu"])
    expect(doc.countLabel).toBe("1 evento")
    expect(doc.calendars.map((item) => item.id)).toEqual(["geral"])
  })

  zoned("events touching the period's edges", () => {
    const doc = build([
      // Ends exactly when the period starts: out.
      event(new Date(2026, 10, 30, 23, 0), new Date(2026, 11, 1, 0, 0), {
        title: "antes",
      }),
      // Straddles the start: in.
      event(new Date(2026, 10, 30, 23, 0), new Date(2026, 11, 1, 1, 0), {
        title: "entra",
      }),
      // Straddles the end: in.
      event(new Date(2026, 11, 31, 23, 0), new Date(2027, 0, 1, 1, 0), {
        title: "sai",
      }),
      // Starts exactly when it ends: out.
      event(new Date(2027, 0, 1, 0, 0), new Date(2027, 0, 1, 1, 0), {
        title: "depois",
      }),
    ])
    expect(titles(doc)).toEqual(["entra", "sai"])
    expect(doc.countLabel).toBe("2 eventos")
    // Each shows only its part inside the period.
    expect(entries(doc).map((entry) => entry.timeLabel)).toEqual([
      "Até 01:00",
      "A partir de 23:00",
    ])
  })

  zoned("the same occurrence twice is one", () => {
    const one = at(7, [9, 0], [10, 0], { id: "dup" })
    const doc = build([one, { ...one }])
    expect(entries(doc)).toHaveLength(1)
    expect(doc.countLabel).toBe("1 evento")
  })

  zoned("occurrences of a series are separate events with their rule", () => {
    const rule: RecurrenceRule = {
      freq: "daily",
      interval: 1,
      ends: { kind: "never" },
    }
    const occurrence = (day: number) =>
      at(day, [8, 0], [8, 30], {
        id: `serie:${day}`,
        eventId: "serie",
        title: "Remédio",
        series: {
          id: "serie",
          rule,
          timeZone: null,
          occurrence: new Date(2026, 11, day, 8),
          isFirst: day === 7,
          isOverride: false,
        },
      })
    const doc = build([occurrence(7), occurrence(8), occurrence(9)])
    expect(entries(doc)).toHaveLength(3)
    expect(new Set(entries(doc).map((entry) => entry.repeat))).toEqual(
      new Set(["Todo dia"])
    )
    expect(doc.countLabel).toBe("3 eventos")
  })

  zoned("a moved occurrence describes the rule from its original day", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      interval: 1,
      ends: { kind: "never" },
    }
    const moved = at(5, [9, 0], [10, 0], {
      id: "serie:3",
      eventId: "serie",
      series: {
        id: "serie",
        rule,
        timeZone: null,
        occurrence: new Date(2026, 11, 3, 9),
        isFirst: false,
        isOverride: true,
      },
    })
    expect(entries(build([moved]))[0]?.repeat).toBe("Todo mês no dia 3")
  })

  zoned("holidays: all-day, no author, in their own calendar", () => {
    const doc = build(
      [
        allDay([2026, 12, 25], [2026, 12, 25], {
          id: "br-2026-12-25-natal",
          calendarId: "feriados",
          title: "Natal",
          description: "Feriado nacional",
          createdBy: null,
          canEdit: false,
          canDelete: false,
        }),
      ],
      { calendarIds: ["geral", "feriados"] }
    )
    expect(entries(doc)[0]).toMatchObject({
      title: "Natal",
      calendarName: "Feriados no Brasil",
      createdBy: null,
      allDay: true,
      repeat: null,
    })
    expect(doc.calendars.map((item) => item.name)).toEqual([
      "Feriados no Brasil",
    ])
    expect(doc.calendars[0]?.color).toBe("red")
  })

  zoned("calendars in the file keep the sidebar order", () => {
    const doc = build(
      [
        at(7, [9, 0], [10, 0], { calendarId: "feriados" }),
        at(8, [9, 0], [10, 0], { calendarId: "so-eu" }),
        at(9, [9, 0], [10, 0], { calendarId: "geral" }),
      ],
      { calendarIds: ["feriados", "so-eu", "geral"] }
    )
    expect(doc.calendars.map((item) => item.id)).toEqual([
      "geral",
      "so-eu",
      "feriados",
    ])
  })
})

describe("order within a day", () => {
  zoned("all-day and continuing first, then by time, title, id", () => {
    const doc = build([
      at(8, [14, 0], [15, 0], { title: "tarde", id: "t" }),
      at(8, [9, 0], [10, 0], { title: "manhã", id: "m" }),
      allDay([2026, 12, 8], [2026, 12, 8], { title: "dia todo", id: "d" }),
      event(new Date(2026, 11, 7, 23, 0), new Date(2026, 11, 8, 1, 0), {
        title: "madrugada",
        id: "n",
      }),
    ])
    const day8 = days(doc).find((day) => day.key === "2026-12-08")
    expect(day8?.entries.map((entry) => entry.title)).toEqual([
      "madrugada",
      "dia todo",
      "manhã",
      "tarde",
    ])
  })

  zoned("ties on start break by title (pt-BR), then id", () => {
    const doc = build([
      at(8, [9, 0], [10, 0], { title: "Zebra", id: "1" }),
      at(8, [9, 0], [10, 0], { title: "Árvore", id: "2" }),
      at(8, [9, 0], [10, 0], { title: "banana", id: "3" }),
      at(8, [9, 0], [10, 0], { title: "banana", id: "0" }),
    ])
    expect(entries(doc).map((entry) => `${entry.title}:${entry.key}`)).toEqual([
      "Árvore:2@2026-12-08",
      "banana:0@2026-12-08",
      "banana:3@2026-12-08",
      "Zebra:1@2026-12-08",
    ])
  })

  zoned("input order does not matter", () => {
    const list = [
      at(8, [14, 0], [15, 0], { id: "a" }),
      at(8, [9, 0], [10, 0], { id: "b" }),
      at(9, [9, 0], [10, 0], { id: "c" }),
    ]
    const forward = build(list)
    const backward = build(list.toReversed())
    expect(entries(backward)).toEqual(entries(forward))
  })
})

describe("grouping by day", () => {
  zoned("one headless section with only the days that have events", () => {
    const doc = build([at(9, [9, 0], [10, 0]), at(7, [9, 0], [10, 0])])
    expect(doc.sections).toHaveLength(1)
    expect(doc.sections[0]).toMatchObject({
      heading: null,
      calendarId: null,
      countLabel: null,
    })
    expect(days(doc).map((day) => day.key)).toEqual([
      "2026-12-07",
      "2026-12-09",
    ])
  })

  zoned("an empty period, with and without empty days", () => {
    const without = build([])
    expect(without.isEmpty).toBe(true)
    expect(without.countLabel).toBe("Nenhum evento")
    expect(without.sections).toHaveLength(1)
    expect(days(without)).toEqual([])
    expect(without.calendars).toEqual([])

    const withEmpty = build([], { includeEmptyDays: true })
    expect(withEmpty.isEmpty).toBe(true)
    expect(days(withEmpty)).toHaveLength(31)
    expect(entries(withEmpty)).toEqual([])
  })

  zoned("empty days are in order, flagged for today and weekends", () => {
    const doc = build([at(9, [9, 0], [10, 0])], { includeEmptyDays: true })
    const all = days(doc)
    expect(all.map((day) => day.key)[0]).toBe("2026-12-01")
    expect(all.at(-1)?.key).toBe("2026-12-31")
    expect(all.find((day) => day.isToday)?.key).toBe("2026-12-05")
    expect(
      all.filter((day) => day.isWeekend).map((day) => day.key.slice(8))
    ).toEqual(["05", "06", "12", "13", "19", "20", "26", "27"])
    expect(all.find((day) => day.key === "2026-12-09")?.entries).toHaveLength(1)
    expect(all.find((day) => day.key === "2026-12-10")?.entries).toEqual([])
  })

  zoned("includeEmptyDays is for the day grouping only", () => {
    const none = build([at(9, [9, 0], [10, 0])], {
      grouping: "none",
      includeEmptyDays: true,
    })
    expect(days(none)).toHaveLength(1)
    const byCalendar = build([at(9, [9, 0], [10, 0])], {
      grouping: "calendar",
      includeEmptyDays: true,
    })
    expect(days(byCalendar)).toHaveLength(1)
  })

  zoned("a one-day period", () => {
    const doc = build([at(5, [9, 0], [10, 0])], {
      period: { preset: "today", from: "2026-12-05", to: "2026-12-05" },
      includeEmptyDays: true,
    })
    expect(doc.periodLabel).toBe("5 de dezembro de 2026")
    expect(days(doc)).toHaveLength(1)
    expect(days(doc)[0]).toMatchObject({
      heading: "Sábado, 5 de dezembro",
      isToday: true,
      isWeekend: true,
    })
  })

  zoned("headings carry the year only when the period crosses years", () => {
    const crossing = build([], {
      period: { preset: "custom", from: "2026-12-28", to: "2027-01-05" },
      includeEmptyDays: true,
    })
    const headings = days(crossing).map((day) => day.heading)
    expect(headings[0]).toBe("Segunda-feira, 28 de dezembro de 2026")
    expect(headings[7]).toBe("Segunda-feira, 4 de janeiro de 2027")
    expect(headings).toHaveLength(9)
    expect(crossing.periodLabel).toBe(
      "28 de dezembro de 2026 a 5 de janeiro de 2027"
    )

    const within = build([], { includeEmptyDays: true })
    expect(days(within)[0]?.heading).toBe("Terça-feira, 1 de dezembro")
  })

  zoned("a year-long period builds quickly and completely", () => {
    const list = Array.from({ length: 400 }, (_, index) =>
      event(
        new Date(2028, 0, 1 + (index % 366), 9),
        new Date(2028, 0, 1 + (index % 366), 10),
        { id: `e${index}` }
      )
    )
    const started = performance.now()
    const doc = build(list, {
      period: { preset: "custom", from: "2028-01-01", to: "2028-12-31" },
      includeEmptyDays: true,
    })
    expect(performance.now() - started).toBeLessThan(1000)
    expect(days(doc)).toHaveLength(366)
    expect(entries(doc)).toHaveLength(400)
    expect(doc.countLabel).toBe("400 eventos")
  })
})

describe("grouping by calendar", () => {
  zoned("a section per calendar with events, in sidebar order", () => {
    const doc = build(
      [
        at(9, [9, 0], [10, 0], { calendarId: "so-eu", title: "b" }),
        at(7, [9, 0], [10, 0], { calendarId: "geral", title: "a1" }),
        at(8, [9, 0], [10, 0], { calendarId: "geral", title: "a2" }),
      ],
      { grouping: "calendar", calendarIds: ["so-eu", "geral", "feriados"] }
    )
    expect(
      doc.sections.map((section) => [
        section.key,
        section.heading,
        section.calendarId,
        section.countLabel,
      ])
    ).toEqual([
      ["calendar:geral", "Geral", "geral", "2 eventos"],
      ["calendar:so-eu", "Só eu", "so-eu", "1 evento"],
    ])
    expect(doc.sections[0]?.days.map((day) => day.key)).toEqual([
      "2026-12-07",
      "2026-12-08",
    ])
    expect(doc.countLabel).toBe("3 eventos")
  })

  zoned("a multi-day event counts once in its calendar's label", () => {
    const doc = build(
      [allDay([2026, 12, 7], [2026, 12, 9]), at(7, [9, 0], [10, 0])],
      { grouping: "calendar" }
    )
    expect(doc.sections[0]?.countLabel).toBe("2 eventos")
    expect(entries(doc)).toHaveLength(4)
  })

  zoned("nothing at all gives no sections", () => {
    const doc = build([], { grouping: "calendar" })
    expect(doc.sections).toEqual([])
    expect(doc.isEmpty).toBe(true)
  })

  zoned("a thousand events label with a thousands separator", () => {
    const many = Array.from({ length: 1200 }, (_, index) =>
      at(7, [9, 0], [10, 0], { id: `m${index}` })
    )
    const doc = build(many, { grouping: "calendar" })
    expect(doc.sections[0]?.countLabel).toBe("1.200 eventos")
    expect(doc.countLabel).toBe("1.200 eventos")
  })
})

describe("no grouping", () => {
  zoned("one heading-less block, chronological", () => {
    const doc = build(
      [
        at(9, [9, 0], [10, 0], { title: "c" }),
        at(7, [14, 0], [15, 0], { title: "b" }),
        at(7, [9, 0], [10, 0], { title: "a" }),
        allDay([2026, 12, 7], [2026, 12, 7], { title: "dia" }),
      ],
      { grouping: "none" }
    )
    expect(doc.sections).toHaveLength(1)
    expect(days(doc)).toHaveLength(1)
    expect(days(doc)[0]).toMatchObject({
      key: "all",
      heading: null,
      shortDate: null,
    })
    expect(titles(doc)).toEqual(["dia", "a", "b", "c"])
  })

  zoned("a multi-day event lists each day in place", () => {
    const doc = build(
      [
        allDay([2026, 12, 7], [2026, 12, 8], { title: "longo" }),
        at(8, [8, 0], [9, 0], { title: "cedo" }),
        at(7, [8, 0], [9, 0], { title: "antes" }),
      ],
      { grouping: "none" }
    )
    expect(
      entries(doc).map((entry) => `${entry.title} ${entry.dateLabel}`)
    ).toEqual([
      "longo seg., 07/12/2026",
      "antes seg., 07/12/2026",
      "longo ter., 08/12/2026",
      "cedo ter., 08/12/2026",
    ])
  })

  zoned("an empty period still has its one section", () => {
    const doc = build([], { grouping: "none" })
    expect(doc.sections).toHaveLength(1)
    expect(entries(doc)).toEqual([])
    expect(doc.isEmpty).toBe(true)
  })
})

describe("countExportEvents", () => {
  zoned("matches the document, whatever the multi-day choice", () => {
    const list = [
      allDay([2026, 12, 7], [2026, 12, 9]),
      event(new Date(2026, 11, 7, 22), new Date(2026, 11, 9, 2)),
      at(8, [9, 0], [10, 0]),
      at(8, [9, 0], [10, 0], { calendarId: "so-eu" }),
      allDay([2026, 11, 20], [2026, 11, 25]),
      at(20, [9, 0], [10, 0], { id: "same" }),
      at(20, [9, 0], [10, 0], { id: "same" }),
    ]
    for (const multiDay of ["each", "first"] as const) {
      for (const grouping of ["day", "calendar", "none"] as const) {
        const patch = { multiDay, grouping, calendarIds: ["geral"] }
        const doc = build(list, patch)
        const count = countExportEvents(list, {
          period: options().period,
          calendarIds: ["geral"],
        })
        expect(count).toBe(4)
        expect(doc.countLabel).toBe("4 eventos")
      }
    }
  })

  zoned("distinct occurrences, not day listings", () => {
    const week = allDay([2026, 12, 1], [2026, 12, 7])
    expect(
      countExportEvents([week], {
        period: options().period,
        calendarIds: ["geral"],
      })
    ).toBe(1)
    expect(build([week]).countLabel).toBe("1 evento")
    expect(entries(build([week]))).toHaveLength(7)
  })

  zoned("zero for nothing, or for unchosen calendars", () => {
    expect(
      countExportEvents([], {
        period: options().period,
        calendarIds: ["geral"],
      })
    ).toBe(0)
    expect(
      countExportEvents([at(7, [9, 0], [10, 0], { calendarId: "so-eu" })], {
        period: options().period,
        calendarIds: ["geral"],
      })
    ).toBe(0)
  })

  zoned("a different period changes the count", () => {
    const list = [at(7, [9, 0], [10, 0]), at(20, [9, 0], [10, 0])]
    const count = (from: string, to: string) =>
      countExportEvents(list, {
        period: { preset: "custom", from, to },
        calendarIds: ["geral"],
      })
    expect(count("2026-12-01", "2026-12-31")).toBe(2)
    expect(count("2026-12-07", "2026-12-07")).toBe(1)
    expect(count("2026-12-08", "2026-12-19")).toBe(0)
  })
})

describe("daylight saving time", () => {
  const march = {
    preset: "custom" as const,
    from: "2026-03-01",
    to: "2026-03-31",
  }

  zoned(
    "every day of a month with a DST change is listed once",
    () => {
      for (const [from, to, count] of [
        ["2026-03-01", "2026-03-31", 31],
        ["2026-11-01", "2026-11-30", 30],
        ["2026-03-08", "2026-03-08", 1],
        ["2026-11-01", "2026-11-01", 1],
      ] as const) {
        const doc = build([], {
          period: { preset: "custom", from, to },
          includeEmptyDays: true,
        })
        const keys = days(doc).map((day) => day.key)
        expect(keys).toHaveLength(count)
        expect(keys[0]).toBe(from)
        expect(keys.at(-1)).toBe(to)
        expect(new Set(keys).size).toBe(count)
      }
    },
    NEW_YORK
  )

  zoned(
    "a timed event across the spring gap keeps its wall clock",
    () => {
      const doc = build(
        [event(new Date(2026, 2, 8, 1, 30), new Date(2026, 2, 8, 3, 30))],
        { period: march }
      )
      const [entry] = entries(doc)
      expect(entry?.timeLabel).toBe("01:30 – 03:30")
      // 02:00 never happened: it is one real hour.
      expect(entry?.duration).toBe("1 h")
      expect(entry?.continuation).toBeNull()
    },
    NEW_YORK
  )

  zoned(
    "a timed event across the fall repeat lasts the real time",
    () => {
      const doc = build(
        [event(new Date(2026, 10, 1, 0, 30), new Date(2026, 10, 1, 3, 30))],
        { period: { preset: "custom", from: "2026-11-01", to: "2026-11-01" } }
      )
      const [entry] = entries(doc)
      expect(entry?.timeLabel).toBe("00:30 – 03:30")
      expect(entry?.duration).toBe("4 h")
    },
    NEW_YORK
  )

  zoned(
    "all-day events across the change count calendar days",
    () => {
      const doc = build([allDay([2026, 3, 7], [2026, 3, 9], { id: "dst" })], {
        period: march,
      })
      expect(entries(doc).map((entry) => entry.key)).toEqual([
        "dst@2026-03-07",
        "dst@2026-03-08",
        "dst@2026-03-09",
      ])
      expect(entries(doc).map((entry) => entry.continuation)).toEqual([
        "Dia 1 de 3",
        "Dia 2 de 3",
        "Dia 3 de 3",
      ])
      expect(entries(doc)[0]?.duration).toBe("3 dias")
    },
    NEW_YORK
  )

  zoned(
    "a night that crosses the 23-hour day ends on the right day",
    () => {
      const doc = build(
        [event(new Date(2026, 2, 7, 22, 0), new Date(2026, 2, 9, 0, 0))],
        { period: march }
      )
      // Ends at 00:00 of the 9th: it covers the 7th and 8th only.
      expect(days(doc).map((day) => day.key)).toEqual([
        "2026-03-07",
        "2026-03-08",
      ])
      expect(entries(doc).map((entry) => entry.timeLabel)).toEqual([
        "A partir de 22:00",
        "Até 00:00",
      ])
    },
    NEW_YORK
  )

  zoned(
    "a short event just after midnight on the DST day",
    () => {
      const doc = build(
        [event(new Date(2026, 2, 8, 0, 15), new Date(2026, 2, 8, 0, 45))],
        { period: { preset: "custom", from: "2026-03-08", to: "2026-03-08" } }
      )
      expect(days(doc).map((day) => day.key)).toEqual(["2026-03-08"])
    },
    NEW_YORK
  )
})
