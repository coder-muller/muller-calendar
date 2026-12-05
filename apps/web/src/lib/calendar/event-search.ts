import { foldForSearch } from "api/calendar-shared"

import { isSameDay } from "@/lib/calendar/dates"

/** A `[start, end)` span of UTF-16 code units of the text it was found in. */
export type Range = readonly [start: number, end: number]

type MatchField = "title" | "description" | "link" | "calendar"

/**
 * What explains a result, for the second line of a row (none for a title
 * hit). `text` is what the row shows; `ranges` index into that text.
 */
export type MatchWhy = {
  field: MatchField
  titleRanges: Range[]
  snippet?: { text: string; ranges: Range[] }
}

/** A filler that no folded search term can contain. */
const PAD = "\u0000"

/**
 * `foldForSearch`, character by character, so the result has exactly the
 * length of the input in UTF-16 units and a range found in it indexes the
 * original text. `foldForSearch` alone does not promise that: lowercasing can
 * change the length of a character (`İ` becomes two units). A character whose
 * fold differs in length is cut or padded to fit.
 */
function foldAligned(text: string) {
  let out = ""
  for (const char of text) {
    const folded = foldForSearch(char)
    out +=
      folded.length === char.length
        ? folded
        : folded.slice(0, char.length).padEnd(char.length, PAD)
  }
  return out
}

/** Where `terms` (already folded, see `searchTerms`) occur in `text`, merged and sorted. */
export function termRanges(text: string, terms: readonly string[]): Range[] {
  if (text === "") return []
  const haystack = foldAligned(text)
  const found: [number, number][] = []
  for (const term of terms) {
    if (term === "") continue
    let from = 0
    while (from <= haystack.length - term.length) {
      const at = haystack.indexOf(term, from)
      if (at === -1) break
      found.push([at, at + term.length])
      // Overlaps count too ("ana" twice in "banana"); the merge joins them.
      from = at + 1
    }
  }
  found.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const merged: [number, number][] = []
  for (const range of found) {
    const last = merged.at(-1)
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([range[0], range[1]])
  }
  return merged
}

const SNIPPET_BEFORE = 48
const SNIPPET_AFTER = 76

const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff

/**
 * A window of `text` around its first range, with "…" where it was cut.
 * Ranges that fall fully inside the window come back shifted to it.
 */
export function snippetAround(text: string, ranges: readonly Range[]) {
  const first = ranges[0]
  if (!first) return { text, ranges: [] as Range[] }
  let start = Math.max(0, first[0] - SNIPPET_BEFORE)
  let end = Math.min(text.length, first[1] + SNIPPET_AFTER)
  // Never cut an astral character in half.
  if (start > 0 && isLowSurrogate(text.charCodeAt(start))) start -= 1
  if (end < text.length && isLowSurrogate(text.charCodeAt(end))) end += 1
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

/** A link as a row shows it: no scheme, no "www.". */
export function displayLink(link: string) {
  return link.replace(/^https?:\/\/(www\.)?/i, "")
}

/**
 * Which field explains the result: the title when it holds every term, then
 * the description, a link, and finally the calendar's name (the only place
 * left for the terms to be). Every term is assumed to match somewhere, as the
 * server guarantees.
 */
export function explainMatch(
  event: {
    title: string
    description: string | null
    links: readonly string[]
  },
  calendarName: string,
  terms: readonly string[]
): MatchWhy {
  const titleRanges = termRanges(event.title, terms)
  const titleFolded = foldAligned(event.title)
  if (terms.every((term) => titleFolded.includes(term))) {
    return { field: "title", titleRanges }
  }

  const description = event.description ?? ""
  const descriptionRanges = termRanges(description, terms)
  if (descriptionRanges.length > 0) {
    return {
      field: "description",
      titleRanges,
      snippet: snippetAround(description, descriptionRanges),
    }
  }

  // The server matches the stored link, scheme and "www." included; the row
  // shows it without them, marking whatever still matches there.
  for (const link of event.links) {
    if (termRanges(link, terms).length > 0) {
      const shown = displayLink(link)
      return {
        field: "link",
        titleRanges,
        snippet: { text: shown, ranges: termRanges(shown, terms) },
      }
    }
  }

  return {
    field: "calendar",
    titleRanges,
    snippet: { text: calendarName, ranges: [] },
  }
}

const dayFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "numeric",
  month: "short",
})
const dayYearFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
})

/**
 * The day at the right edge of a row: "Hoje", "Amanhã", "Ontem", else
 * "ter., 8 dez." (with the year when it is not this year: "seg., 8 dez. 2025").
 */
export function shortDay(date: Date, today: Date) {
  if (isSameDay(date, today)) return "Hoje"
  const day = (offset: number) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset)
  if (isSameDay(date, day(1))) return "Amanhã"
  if (isSameDay(date, day(-1))) return "Ontem"
  const format =
    date.getFullYear() === today.getFullYear() ? dayFormat : dayYearFormat
  return format.format(date).replaceAll(" de ", " ")
}
