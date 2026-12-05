import { describeLink } from "@/lib/calendar/links"

import type { ProtoCalendar, ProtoData, ProtoEvent } from "./data"

/**
 * The prototype's search: accent- and case-insensitive, every word must
 * appear somewhere (title, description, links, calendar name), title hits
 * rank first. The real one will run on the server (Postgres unaccent +
 * pg_trgm); this stands in for it so the UI can be judged with real speed.
 */

export type Range = readonly [start: number, end: number]

export type MatchField = "title" | "description" | "link" | "calendar"

export type SearchHit = {
  event: ProtoEvent
  calendar: ProtoCalendar
  /** Where the hit that explains the result is, after the title. */
  field: MatchField
  titleRanges: Range[]
  /** A short window of the field that matched, when it is not the title. */
  snippet?: { text: string; ranges: Range[] }
  /** Upcoming (or happening now) vs. already over. */
  upcoming: boolean
  score: number
}

export type SearchOptions = {
  /** Only these calendars; all when empty or undefined. */
  calendarIds?: readonly string[]
  when?: "all" | "upcoming" | "past"
}

/** Lowercase and strip diacritics, keeping one char per char so ranges map back. */
export function fold(text: string) {
  let out = ""
  for (const ch of text) {
    const base = ch.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    // Keep 1:1 length per UTF-16 unit so indices stay valid.
    out += base.length === ch.length ? base : ch.toLowerCase().padEnd(ch.length, " ")
  }
  return out
}

function terms(query: string) {
  return fold(query).split(/\s+/).filter(Boolean)
}

function rangesOf(haystack: string, needles: string[]): Range[] {
  const ranges: Range[] = []
  for (const needle of needles) {
    let from = 0
    while (from <= haystack.length) {
      const at = haystack.indexOf(needle, from)
      if (at === -1) break
      ranges.push([at, at + needle.length])
      from = at + needle.length
    }
  }
  ranges.sort((a, b) => a[0] - b[0])
  const merged: Range[] = []
  for (const r of ranges) {
    const last = merged.at(-1)
    if (last && r[0] <= last[1]) merged[merged.length - 1] = [last[0], Math.max(last[1], r[1])]
    else merged.push(r)
  }
  return merged
}

function snippet(text: string, ranges: Range[], radius = 48) {
  const first = ranges[0]
  if (!first) return { text, ranges }
  const start = Math.max(0, first[0] - radius)
  const end = Math.min(text.length, first[1] + radius * 1.6)
  const head = start > 0 ? "…" : ""
  const tail = end < text.length ? "…" : ""
  const shift = start - head.length
  return {
    text: head + text.slice(start, end) + tail,
    ranges: ranges
      .filter(([s, e]) => s >= start && e <= end)
      .map(([s, e]) => [s - shift, e - shift] as const),
  }
}

type Indexed = {
  event: ProtoEvent
  calendar: ProtoCalendar
  title: string
  description: string
  links: { raw: string; label: string; folded: string }[]
  calendarName: string
}

const indexCache = new WeakMap<ProtoData, Indexed[]>()

function indexOf(data: ProtoData): Indexed[] {
  const cached = indexCache.get(data)
  if (cached) return cached
  const calendars = new Map(data.calendars.map((c) => [c.id, c]))
  const index = data.events.flatMap((event) => {
    const calendar = calendars.get(event.calendarId)
    if (!calendar) return []
    return [
      {
        event,
        calendar,
        title: fold(event.title),
        description: fold(event.description ?? ""),
        links: event.links.map((raw) => {
          const label = describeLink(raw).label
          return { raw, label, folded: fold(raw) }
        }),
        calendarName: fold(calendar.name),
      },
    ]
  })
  indexCache.set(data, index)
  return index
}

/**
 * Every hit for `query`. Upcoming events come first, soonest first; then past
 * ones, most recent first. Inside that order a title hit outranks the rest.
 */
export function search(
  data: ProtoData,
  query: string,
  options: SearchOptions = {}
): SearchHit[] {
  const words = terms(query)
  if (words.length === 0) return []
  const now = data.today.getTime()
  const allowed =
    options.calendarIds && options.calendarIds.length > 0
      ? new Set(options.calendarIds)
      : null

  const hits: SearchHit[] = []
  for (const item of indexOf(data)) {
    if (allowed && !allowed.has(item.calendar.id)) continue
    const upcoming = item.event.end.getTime() > now
    if (options.when === "upcoming" && !upcoming) continue
    if (options.when === "past" && upcoming) continue

    const linkText = item.links.map((l) => l.folded).join(" ")
    const everyWordFound = words.every(
      (w) =>
        item.title.includes(w) ||
        item.description.includes(w) ||
        linkText.includes(w) ||
        item.calendarName.includes(w)
    )
    if (!everyWordFound) continue

    const titleRanges = rangesOf(item.title, words)
    let field: MatchField = "title"
    let snip: SearchHit["snippet"]
    const titleCovers = words.every((w) => item.title.includes(w))
    if (!titleCovers) {
      const descRanges = rangesOf(item.description, words)
      const link = item.links.find((l) => words.some((w) => l.folded.includes(w)))
      if (descRanges.length > 0) {
        field = "description"
        snip = snippet(item.event.description ?? "", descRanges)
      } else if (link) {
        field = "link"
        snip = { text: link.raw, ranges: rangesOf(link.folded, words) }
      } else {
        field = "calendar"
      }
    }

    const titleScore = titleCovers
      ? item.title.startsWith(words[0]!)
        ? 3
        : 2
      : titleRanges.length > 0
        ? 1
        : 0
    hits.push({
      event: item.event,
      calendar: item.calendar,
      field,
      titleRanges,
      ...(snip ? { snippet: snip } : {}),
      upcoming,
      score: titleScore,
    })
  }

  return hits.sort((a, b) => {
    if (a.upcoming !== b.upcoming) return a.upcoming ? -1 : 1
    const ta = a.event.start.getTime()
    const tb = b.event.start.getTime()
    // Same day: title hits first.
    const sameDay = Math.floor(ta / 86_400_000) === Math.floor(tb / 86_400_000)
    if (sameDay && a.score !== b.score) return b.score - a.score
    return a.upcoming ? ta - tb : tb - ta
  })
}

/* ---------- formatting ---------- */

const dayFmt = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "numeric",
  month: "short",
})
const dayYearFmt = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
})
const timeFmt = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
})
const monthFmt = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" })

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** "Hoje", "Amanhã", "Ontem", or "qua., 9 de dez." (with year when not this year). */
export function formatDay(date: Date, today: Date) {
  if (sameDay(date, today)) return "Hoje"
  const tomorrow = new Date(today)
  tomorrow.setDate(today.getDate() + 1)
  if (sameDay(date, tomorrow)) return "Amanhã"
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (sameDay(date, yesterday)) return "Ontem"
  const fmt = date.getFullYear() === today.getFullYear() ? dayFmt : dayYearFmt
  return fmt.format(date).replace(/\.,/, ".,")
}

/** "14:00 – 15:00", or "Dia inteiro". */
export function formatTimeRange(event: ProtoEvent) {
  if (event.allDay) return "Dia inteiro"
  return `${timeFmt.format(event.start)} – ${timeFmt.format(event.end)}`
}

export function formatTime(date: Date) {
  return timeFmt.format(date)
}

/** "dezembro de 2026", capitalised. */
export function formatMonth(date: Date) {
  const text = monthFmt.format(date)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Relative distance for the right edge of a row: "em 3 dias", "há 2 semanas". */
export function formatRelative(date: Date, today: Date) {
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOf(date) - startOf(today)) / 86_400_000)
  const rtf = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" })
  if (Math.abs(days) < 7) return rtf.format(days, "day")
  if (Math.abs(days) < 31) return rtf.format(Math.round(days / 7), "week")
  if (Math.abs(days) < 365) return rtf.format(Math.round(days / 30), "month")
  return rtf.format(Math.round(days / 365), "year")
}

/** "1 resultado" / "12 resultados". */
export function formatCount(n: number) {
  return new Intl.PluralRules("pt-BR").select(n) === "one"
    ? `${n} resultado`
    : `${n.toLocaleString("pt-BR")} resultados`
}

export { describeLink }
