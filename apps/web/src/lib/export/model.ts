import {
  addDays,
  differenceInMinutes,
  formatDuration,
  formatTime,
  formatTimeRange,
  isSameDay,
  isWeekend,
  startOfDay,
  timeZoneLabel,
  toDateKey,
} from "@/lib/calendar/dates"
import { describeLink } from "@/lib/calendar/links"
import { describeRule } from "@/lib/calendar/recurrence-copy"
import type { Calendar, CalendarEvent } from "@/lib/calendar/types"

import type {
  ExportCalendar,
  ExportDay,
  ExportDocument,
  ExportEntry,
  ExportSection,
} from "./document"
import {
  EXPORT_FIELD_COPY,
  EXPORT_FIELDS,
  type ExportField,
  type ExportOptions,
} from "./options"
import { describePeriodLong, periodBounds, periodDayCount } from "./period"

const LOCALE = "pt-BR"
const ALL_DAY = "Dia inteiro"
const MAXIMUM_NAMED_CALENDARS = 4
const UNTITLED = "Sem título"
const EMPTY_MESSAGE = "Nenhum evento neste período."
const ALL_CALENDARS = "Todos os calendários"

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0")
}

/** "07/12/2026" */
function shortDate(date: Date): string {
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${pad(date.getFullYear(), 4)}`
}

/** "07/12" */
function shortDayMonth(date: Date): string {
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase(LOCALE) + text.slice(1)
}

function utcDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
}

/** Whole local days from `a` to `b` (both local midnights), DST-proof. */
function dayDiff(a: Date, b: Date): number {
  return Math.round((utcDay(b) - utcDay(a)) / 86_400_000)
}

function countLabel(count: number): string {
  if (count === 0) {
    return "Nenhum evento"
  }
  const formatted = new Intl.NumberFormat(LOCALE).format(count)
  return `${formatted} ${count === 1 ? "evento" : "eventos"}`
}

function plainCompare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

// ---------------------------------------------------------------------------
// Which events, and which days each one covers
// ---------------------------------------------------------------------------

type Span = {
  /** Local midnight of the first day. */
  first: Date
  /** Local midnight of the last day it touches. */
  last: Date
  /** How many local days it touches. */
  days: number
}

/**
 * The local days an event touches. All-day events end at the midnight AFTER
 * their last day, and a timed one that ends exactly at midnight stops on
 * the day before: neither "owns" the next day.
 */
function spanOf(event: CalendarEvent): Span {
  const first = startOfDay(event.start)
  let last: Date
  if (event.end.getTime() <= event.start.getTime()) {
    last = first
  } else if (
    event.allDay ||
    event.end.getTime() === startOfDay(event.end).getTime()
  ) {
    last = startOfDay(addDays(event.end, -1))
  } else {
    last = startOfDay(event.end)
  }
  if (last.getTime() < first.getTime()) {
    last = first
  }
  return { first, last, days: dayDiff(first, last) + 1 }
}

function overlaps(event: CalendarEvent, start: Date, end: Date): boolean {
  const from = event.start.getTime()
  const to = event.end.getTime()
  if (from >= end.getTime()) {
    return false
  }
  // An instant (no length) belongs to the period it falls in.
  return to > start.getTime() || (to === from && from >= start.getTime())
}

/** The distinct occurrences in the period and the chosen calendars. */
function selectEvents(
  events: readonly CalendarEvent[],
  calendarIds: ReadonlySet<string>,
  period: ExportOptions["period"]
): CalendarEvent[] {
  const { start, end } = periodBounds(period)
  const seen = new Set<string>()
  const selected: CalendarEvent[] = []
  for (const event of events) {
    if (
      calendarIds.has(event.calendarId) &&
      !seen.has(event.id) &&
      overlaps(event, start, end)
    ) {
      seen.add(event.id)
      selected.push(event)
    }
  }
  return selected
}

/** How many events the file would hold (an event counts once). */
export function countExportEvents(
  events: CalendarEvent[],
  options: Pick<ExportOptions, "period" | "calendarIds">
): number {
  return selectEvents(events, new Set(options.calendarIds), options.period)
    .length
}

// ---------------------------------------------------------------------------
// Listings: an event on one of its days
// ---------------------------------------------------------------------------

type Listing = {
  event: CalendarEvent
  calendar: Calendar
  span: Span
  day: Date
  dayKey: string
  /** 0 on the event's first day. */
  index: number
}

/** Where an event is listed, by the multi-day choice. */
function listingsOf(
  event: CalendarEvent,
  calendar: Calendar,
  multiDay: ExportOptions["multiDay"],
  period: { first: Date; last: Date }
): Listing[] {
  const span = spanOf(event)
  const make = (index: number): Listing => {
    const day = addDays(span.first, index)
    return { event, calendar, span, day, dayKey: toDateKey(day), index }
  }

  const firstInPeriod = Math.max(0, dayDiff(span.first, period.first))
  if (multiDay === "first") {
    return [make(firstInPeriod)]
  }
  const lastInPeriod = Math.min(span.days - 1, dayDiff(span.first, period.last))
  const listings: Listing[] = []
  for (let index = firstInPeriod; index <= lastInPeriod; index += 1) {
    listings.push(make(index))
  }
  return listings
}

type Formatters = {
  weekdayShort: Intl.DateTimeFormat
  weekdayLong: Intl.DateTimeFormat
  monthLong: Intl.DateTimeFormat
  collator: Intl.Collator
}

/** Built per document, since a formatter fixes the time zone it was made in. */
function makeFormatters(): Formatters {
  return {
    weekdayShort: new Intl.DateTimeFormat(LOCALE, { weekday: "short" }),
    weekdayLong: new Intl.DateTimeFormat(LOCALE, { weekday: "long" }),
    monthLong: new Intl.DateTimeFormat(LOCALE, { month: "long" }),
    collator: new Intl.Collator(LOCALE),
  }
}

/** All-day and continuing events lead their day; the rest follow by time. */
function leadsItsDay(listing: Listing): boolean {
  return (
    listing.event.allDay || listing.day.getTime() > listing.span.first.getTime()
  )
}

function compareListings(collator: Intl.Collator) {
  return (a: Listing, b: Listing): number =>
    Number(!leadsItsDay(a)) - Number(!leadsItsDay(b)) ||
    a.event.start.getTime() - b.event.start.getTime() ||
    collator.compare(a.event.title, b.event.title) ||
    plainCompare(a.event.id, b.event.id)
}

function compareAcrossDays(collator: Intl.Collator) {
  const withinDay = compareListings(collator)
  return (a: Listing, b: Listing): number =>
    plainCompare(a.dayKey, b.dayKey) || withinDay(a, b)
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

function describeDuration(event: CalendarEvent, span: Span): string {
  if (event.allDay) {
    return `${span.days} ${span.days === 1 ? "dia" : "dias"}`
  }
  return formatDuration(differenceInMinutes(event.end, event.start))
}

type When = Pick<ExportEntry, "timeLabel" | "timeShort" | "timeShortEnd">

function describeWhen(
  listing: Listing,
  multiDay: ExportOptions["multiDay"]
): When {
  const { event, span, index } = listing
  const multi = span.days > 1

  if (multiDay === "first" && multi) {
    // One line for the whole stretch; the end date rides on the second line.
    const until = `até ${shortDayMonth(span.last)}`
    return event.allDay
      ? { timeLabel: ALL_DAY, timeShort: ALL_DAY, timeShortEnd: until }
      : {
          timeLabel: formatTimeRange(event.start, event.end),
          timeShort: formatTime(event.start),
          timeShortEnd: until,
        }
  }

  if (event.allDay) {
    return { timeLabel: ALL_DAY, timeShort: ALL_DAY, timeShortEnd: null }
  }
  if (!multi) {
    return {
      timeLabel: formatTimeRange(event.start, event.end),
      timeShort: formatTime(event.start),
      timeShortEnd: formatTime(event.end),
    }
  }
  if (index === 0) {
    return {
      timeLabel: `A partir de ${formatTime(event.start)}`,
      timeShort: formatTime(event.start),
      timeShortEnd: null,
    }
  }
  if (index === span.days - 1) {
    const until = `Até ${formatTime(event.end)}`
    return { timeLabel: until, timeShort: until, timeShortEnd: null }
  }
  return { timeLabel: ALL_DAY, timeShort: ALL_DAY, timeShortEnd: null }
}

function describeDate(
  listing: Listing,
  multiDay: ExportOptions["multiDay"],
  formatters: Formatters
): string {
  const { span } = listing
  if (multiDay === "first" && span.days > 1) {
    return span.first.getFullYear() === span.last.getFullYear()
      ? `${shortDayMonth(span.first)} – ${shortDate(span.last)}`
      : `${shortDate(span.first)} – ${shortDate(span.last)}`
  }
  return `${formatters.weekdayShort.format(listing.day)}, ${shortDate(listing.day)}`
}

/** Zone-less wall clock for a spreadsheet cell. */
function cell(date: Date): string {
  return `${toDateKey(date)}T${formatTime(date)}`
}

function toEntry(
  listing: Listing,
  multiDay: ExportOptions["multiDay"],
  formatters: Formatters
): ExportEntry {
  const { event, calendar, span } = listing
  const description = event.description?.trim() ?? ""
  const title = event.title.trim()

  return {
    key: multiDay === "each" ? `${event.id}@${listing.dayKey}` : event.id,
    calendarId: event.calendarId,
    ...describeWhen(listing, multiDay),
    dateLabel: describeDate(listing, multiDay, formatters),
    allDay: event.allDay,
    continuation:
      multiDay === "each" && span.days > 1
        ? `Dia ${listing.index + 1} de ${span.days}`
        : null,
    title: title === "" ? UNTITLED : title,
    description: description === "" ? null : description,
    links: [...event.links],
    linkLabels: event.links.map((url) => describeLink(url).label),
    calendarName: calendar.name,
    // The rule is anchored on the occurrence's original start: a moved one
    // would otherwise read "no dia 5" for a rule on the 3rd.
    repeat: event.series
      ? describeRule(event.series.rule, event.series.occurrence)
      : null,
    duration: describeDuration(event, span),
    createdBy: event.createdBy?.name ?? null,
    startCell: event.allDay ? toDateKey(span.first) : cell(event.start),
    endCell: event.allDay ? toDateKey(span.last) : cell(event.end),
  }
}

// ---------------------------------------------------------------------------
// Days and sections
// ---------------------------------------------------------------------------

type PeriodDay = { date: Date; key: string }

function periodDays(period: ExportOptions["period"]): PeriodDay[] {
  const { start } = periodBounds(period)
  return Array.from({ length: periodDayCount(period) }, (_, index) => {
    const date = addDays(start, index)
    return { date, key: toDateKey(date) }
  })
}

function groupByDay(listings: Listing[]): Map<string, Listing[]> {
  const byDay = new Map<string, Listing[]>()
  for (const listing of listings) {
    const bucket = byDay.get(listing.dayKey)
    if (bucket) {
      bucket.push(listing)
    } else {
      byDay.set(listing.dayKey, [listing])
    }
  }
  return byDay
}

function calendarsLabel(
  calendars: readonly Calendar[],
  chosen: readonly Calendar[]
): string {
  const chosenIds = new Set(chosen.map((calendar) => calendar.id))
  const everyCalendar = calendars.every((calendar) =>
    chosenIds.has(calendar.id)
  )
  const visible = calendars.filter((calendar) => !calendar.hidden)
  const everyVisible =
    visible.every((calendar) => chosenIds.has(calendar.id)) &&
    chosen.every((calendar) => !calendar.hidden)

  if (chosen.length > 0 && (everyCalendar || everyVisible)) {
    return ALL_CALENDARS
  }
  if (chosen.length > MAXIMUM_NAMED_CALENDARS) {
    return `${chosen.length} calendários`
  }
  return new Intl.ListFormat(LOCALE, {
    style: "long",
    type: "conjunction",
  }).format(chosen.map((calendar) => calendar.name))
}

/** The zone's own name ("Horário de Brasília"), or its offset as a fallback. */
function zoneName(now: Date): string {
  const part = new Intl.DateTimeFormat(LOCALE, {
    timeZoneName: "longGeneric",
  })
    .formatToParts(now)
    .find((item) => item.type === "timeZoneName")
  return part?.value ?? timeZoneLabel(now)
}

function generatedLabel(now: Date, formatters: Formatters): string {
  const date = `${now.getDate()} de ${formatters.monthLong.format(now)} de ${now.getFullYear()}`
  return `Gerado em ${date} às ${formatTime(now)} · ${zoneName(now)}`
}

// ---------------------------------------------------------------------------
// The document
// ---------------------------------------------------------------------------

export function buildExportDocument(args: {
  events: CalendarEvent[]
  calendars: Calendar[]
  options: ExportOptions
  spaceName: string
  now: Date
}): ExportDocument {
  const { events, calendars, options, now } = args
  const formatters = makeFormatters()
  const { period, multiDay, grouping } = options
  const spaceName = args.spaceName.trim()

  const chosenIds = new Set(options.calendarIds)
  // The sidebar's order, whatever order the ids came in.
  const chosen = calendars.filter((calendar) => chosenIds.has(calendar.id))
  const byId = new Map(chosen.map((calendar) => [calendar.id, calendar]))

  const selected = selectEvents(events, new Set(byId.keys()), period)
  const days = periodDays(period)
  const bounds = {
    first: days[0]?.date ?? periodBounds(period).start,
    last: days[days.length - 1]?.date ?? periodBounds(period).start,
  }

  const listings: Listing[] = []
  for (const event of selected) {
    const calendar = byId.get(event.calendarId)
    if (calendar) {
      listings.push(...listingsOf(event, calendar, multiDay, bounds))
    }
  }

  const entriesOf = (items: Listing[]) =>
    items
      .toSorted(compareListings(formatters.collator))
      .map((item) => toEntry(item, multiDay, formatters))

  const makeDay = (day: PeriodDay, items: Listing[]): ExportDay => ({
    key: day.key,
    heading: dayHeading(day.date, period, formatters),
    shortDate: shortDate(day.date),
    isToday: isSameDay(day.date, now),
    isWeekend: isWeekend(day.date),
    entries: entriesOf(items),
  })

  const daysOf = (items: Listing[], includeEmpty: boolean): ExportDay[] => {
    const byDay = groupByDay(items)
    return days
      .filter((day) => includeEmpty || byDay.has(day.key))
      .map((day) => makeDay(day, byDay.get(day.key) ?? []))
  }

  let sections: ExportSection[]
  if (grouping === "calendar") {
    sections = chosen.flatMap((calendar): ExportSection[] => {
      const own = listings.filter((item) => item.calendar.id === calendar.id)
      if (own.length === 0) {
        return []
      }
      const count = selected.filter(
        (event) => event.calendarId === calendar.id
      ).length
      return [
        {
          key: `calendar:${calendar.id}`,
          heading: calendar.name,
          calendarId: calendar.id,
          countLabel: countLabel(count),
          days: daysOf(own, false),
        },
      ]
    })
  } else if (grouping === "none") {
    const entries = listings
      .toSorted(compareAcrossDays(formatters.collator))
      .map((item) => toEntry(item, multiDay, formatters))
    sections = [
      {
        key: "all",
        heading: null,
        calendarId: null,
        countLabel: null,
        days: [
          {
            key: "all",
            heading: null,
            shortDate: null,
            isToday: false,
            isWeekend: false,
            entries,
          },
        ],
      },
    ]
  } else {
    sections = [
      {
        key: "all",
        heading: null,
        calendarId: null,
        countLabel: null,
        days: daysOf(listings, options.includeEmptyDays),
      },
    ]
  }

  const present = new Set(listings.map((item) => item.calendar.id))
  const fields: ExportField[] = EXPORT_FIELDS.filter((field) =>
    options.fields.includes(field)
  )
  const headers: Record<ExportField, string> = {
    time: EXPORT_FIELD_COPY.time.label,
    title: EXPORT_FIELD_COPY.title.label,
    calendar: EXPORT_FIELD_COPY.calendar.label,
    description: EXPORT_FIELD_COPY.description.label,
    links: EXPORT_FIELD_COPY.links.label,
    repeat: EXPORT_FIELD_COPY.repeat.label,
    duration: EXPORT_FIELD_COPY.duration.label,
    createdBy: EXPORT_FIELD_COPY.createdBy.label,
  }
  const legend: ExportCalendar[] = chosen
    .filter((calendar) => present.has(calendar.id))
    .map(({ id, name, color }) => ({ id, name, color }))

  return {
    format: options.format,
    layout: options.layout,
    orientation: options.orientation,
    title: spaceName === "" ? "Agenda" : `Agenda de ${spaceName}`,
    periodLabel: describePeriodLong(period),
    calendarsLabel: calendarsLabel(calendars, chosen),
    generatedLabel: generatedLabel(now, formatters),
    countLabel: countLabel(selected.length),
    fields,
    headers,
    calendars: legend,
    sections,
    isEmpty: selected.length === 0,
    emptyMessage: EMPTY_MESSAGE,
  }
}

/** "Segunda-feira, 7 de dezembro", with the year when the period spans two. */
function dayHeading(
  date: Date,
  period: ExportOptions["period"],
  formatters: Formatters
): string {
  const crossesYears = period.from.slice(0, 4) !== period.to.slice(0, 4)
  const weekday = capitalize(formatters.weekdayLong.format(date))
  const base = `${weekday}, ${date.getDate()} de ${formatters.monthLong.format(date)}`
  return crossesYears ? `${base} de ${date.getFullYear()}` : base
}
