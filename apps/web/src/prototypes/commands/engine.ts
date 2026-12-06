import type { ProtoData, ProtoEvent } from "./data"

/**
 * The prototype's search: accent- and case-insensitive, every typed word must
 * start a word (or sit inside one) of the label, the keywords or, for events,
 * the title and description. Commands and events share one score scale so the
 * "Mesclada" variant can interleave them.
 */

export type Range = readonly [start: number, end: number]

/** Lowercase and strip diacritics, keeping one char per UTF-16 unit so ranges map back. */
export function fold(text: string) {
  let out = ""
  for (const ch of text) {
    const base = ch.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    out += base.length === ch.length ? base : ch.toLowerCase().padEnd(ch.length, " ")
  }
  return out
}

export function terms(query: string) {
  return fold(query).split(/\s+/).filter(Boolean)
}

const WORD_CHAR = /[\p{L}\p{N}]/u

/** 3: starts the text. 2: starts a word. 1: inside a word. 0: absent. */
function locate(text: string, term: string): { tier: 0 | 1 | 2 | 3; at: number } {
  if (text.startsWith(term)) return { tier: 3, at: 0 }
  let from = 0
  let inside = -1
  while (from <= text.length) {
    const at = text.indexOf(term, from)
    if (at === -1) break
    if (at === 0 || !WORD_CHAR.test(text[at - 1]!)) return { tier: 2, at }
    if (inside === -1) inside = at
    from = at + 1
  }
  return inside === -1 ? { tier: 0, at: -1 } : { tier: 1, at: inside }
}

const LABEL_SCORE = [0, 90, 200, 300] as const
const KEY_SCORE = [0, 50, 140, 160] as const
const DESC_SCORE = [0, 15, 35, 40] as const

function mergeRanges(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0])
  const out: Range[] = []
  for (const r of sorted) {
    const last = out.at(-1)
    if (last && r[0] <= last[1]) out[out.length - 1] = [last[0], Math.max(last[1], r[1])]
    else out.push(r)
  }
  return out
}

export type Match = {
  score: number
  /** Ranges inside the label (or title) to show in semibold. */
  ranges: Range[]
  /** Every typed word starts a word of the label: a "strong" hit. */
  strong: boolean
}

/** Score `label` plus secondary `keys`; null when a typed word is nowhere. */
export function matchText(
  words: string[],
  label: string,
  keys: readonly string[],
  secondary: "keyword" | "description" = "keyword"
): Match | null {
  if (words.length === 0) return null
  const scale = secondary === "keyword" ? KEY_SCORE : DESC_SCORE
  let total = 0
  let strong = true
  const ranges: Range[] = []
  for (const word of words) {
    const inLabel = locate(label, word)
    let best: number = LABEL_SCORE[inLabel.tier]
    if (inLabel.tier < 2) strong = false
    if (inLabel.tier > 0) ranges.push([inLabel.at, inLabel.at + word.length])
    for (const key of keys) {
      const hit = locate(key, word)
      best = Math.max(best, scale[hit.tier])
    }
    if (best === 0) return null
    total += best
  }
  return { score: total / words.length, ranges: mergeRanges(ranges), strong }
}

/* ------------------------------------------------------------------ events */

export type EventHit = {
  event: ProtoEvent
  upcoming: boolean
  score: number
  titleRanges: Range[]
  snippet?: { text: string; ranges: Range[] }
}

type Indexed = { event: ProtoEvent; title: string; description: string }
const indexCache = new WeakMap<ProtoData, Indexed[]>()

function indexOf(data: ProtoData) {
  let index = indexCache.get(data)
  if (!index) {
    index = data.events.map((event) => ({
      event,
      title: fold(event.title),
      description: fold(event.description ?? ""),
    }))
    indexCache.set(data, index)
  }
  return index
}

function snippetOf(description: string, folded: string, words: string[]) {
  let at = -1
  for (const w of words) {
    const i = folded.indexOf(w)
    if (i !== -1 && (at === -1 || i < at)) at = i
  }
  if (at === -1) return undefined
  const start = Math.max(0, at - 24)
  const end = Math.min(description.length, at + 60)
  const head = start > 0 ? "…" : ""
  const tail = end < description.length ? "…" : ""
  const shift = start - head.length
  const ranges: Range[] = []
  for (const w of words) {
    const i = folded.indexOf(w, start)
    if (i !== -1 && i + w.length <= end) ranges.push([i - shift, i + w.length - shift])
  }
  return { text: head + description.slice(start, end) + tail, ranges: mergeRanges(ranges) }
}

/** Upcoming first (soonest first), then past (most recent first), unless sorted by score by the caller. */
export function searchEvents(data: ProtoData, query: string): EventHit[] {
  const words = terms(query)
  if (words.length === 0) return []
  const now = data.today.getTime()
  const hits: EventHit[] = []
  for (const item of indexOf(data)) {
    const m = matchText(words, item.title, [item.description], "description")
    if (!m) continue
    const titleHit = words.every((w) => item.title.includes(w))
    const snippet = titleHit ? undefined : snippetOf(item.event.description ?? "", item.description, words)
    hits.push({
      event: item.event,
      upcoming: item.event.end.getTime() > now,
      score: m.score,
      titleRanges: titleHit ? m.ranges : [],
      ...(snippet ? { snippet } : {}),
    })
  }
  return hits.sort((a, b) => {
    if (a.upcoming !== b.upcoming) return a.upcoming ? -1 : 1
    const ta = a.event.start.getTime()
    const tb = b.event.start.getTime()
    return a.upcoming ? ta - tb : tb - ta
  })
}

/* -------------------------------------------------------------- formatting */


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

/** Short day for the right edge of a row: "Hoje", "ter., 8 dez.". */
export function shortDay(date: Date, today: Date) {
  return formatDay(date, today).replace(/ de /g, " ")
}
