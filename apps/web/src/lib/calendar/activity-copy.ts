import type { RecurrenceRule } from "api/calendar-recurrence"

import type {
  ActivityActor,
  ActivityChange,
  ActivityEntry,
} from "@/lib/calendar/activity"
import {
  addDays,
  formatTime,
  isSameDay,
  parseDateKey,
  startOfDay,
  toDateKey,
} from "@/lib/calendar/dates"
import { describeRule } from "@/lib/calendar/recurrence-copy"
import { parseTimes, type WireTimes } from "@/lib/calendar/types"

/**
 * pt-BR copy for an event's history, pure so it can be tested: who did it,
 * what they did, when, and how a before → after reads. Dates come from Intl
 * like the rest of the app. `now` is always passed in, never read, so the
 * relative times are testable and the screen decides how often they tick.
 */

const LOCALE = "pt-BR"
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
const MINUTE_MS = 60_000
const HOUR_MS = 3_600_000
/** Past this, "há 7 h" stops helping and the clock time takes over. */
const RELATIVE_LIMIT_MS = 6 * HOUR_MS

const dayMonth = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
})
const dayMonthYear = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
})
const weekdayDay = new Intl.DateTimeFormat(LOCALE, {
  weekday: "short",
  day: "numeric",
  month: "short",
})
const weekdayDayYear = new Intl.DateTimeFormat(LOCALE, {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
})

function sameYear(date: Date, now: Date) {
  return date.getFullYear() === now.getFullYear()
}

/** "12 de dez.", with the year only when it is not the current one. */
function formatShortDate(date: Date, now: Date): string {
  return (sameYear(date, now) ? dayMonth : dayMonthYear).format(date)
}

/** "qua., 2 de dez.", with the year only when it is not the current one. */
function formatWeekdayDate(date: Date, now: Date): string {
  return (sameYear(date, now) ? weekdayDay : weekdayDayYear).format(date)
}

/** "Você" for the signed-in user, their name for anyone else. */
export function actorLabel(
  actor: ActivityActor | null,
  viewerId: string | null
): string {
  if (!actor) return "Alguém"
  return actor.id === viewerId ? "Você" : actor.name
}

/** Lower-cased for the middle of a sentence ("Editado por você"). */
function actorInSentence(
  actor: ActivityActor | null,
  viewerId: string | null
): string {
  if (!actor) return "alguém"
  return actor.id === viewerId ? "você" : actor.name
}

// ---------------------------------------------------------------------------
// When
// ---------------------------------------------------------------------------

/** "agora", "há 5 min", "há 2 h" under 6 hours, else the clock: "14:32". */
export function formatRelative(at: Date, now: Date): string {
  const elapsed = now.getTime() - at.getTime()
  if (elapsed < MINUTE_MS) return "agora"
  if (elapsed < HOUR_MS) return `há ${Math.floor(elapsed / MINUTE_MS)} min`
  if (elapsed < RELATIVE_LIMIT_MS)
    return `há ${Math.floor(elapsed / HOUR_MS)} h`
  return formatTime(at)
}

/** The day heading of a group: "Hoje", "Ontem", else "qua., 2 de dez.". */
export function dayLabel(date: Date, now: Date): string {
  if (isSameDay(date, now)) return "Hoje"
  if (isSameDay(date, addDays(now, -1))) return "Ontem"
  return formatWeekdayDate(date, now)
}

/** For a tooltip: "quarta-feira, 2 de dezembro de 2026, 14:32". */
const fullStamp = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
})

export function describeInstant(at: Date): string {
  return `${fullStamp.format(at)}, ${formatTime(at)}`
}

/**
 * The time in a row that only has room for a word: relative while recent,
 * then "hoje", "ontem" or the date.
 */
function summaryTime(at: Date, now: Date): string {
  if (now.getTime() - at.getTime() < RELATIVE_LIMIT_MS) {
    return formatRelative(at, now)
  }
  if (isSameDay(at, now)) return "hoje"
  if (isSameDay(at, addDays(now, -1))) return "ontem"
  return formatShortDate(at, now)
}

export type DayGroup = {
  /** "YYYY-MM-DD" of the local day. */
  key: string
  label: string
  entries: ActivityEntry[]
}

/** Newest-first entries split by local day, in the same order. */
export function groupByDay(
  entries: readonly ActivityEntry[],
  now: Date
): DayGroup[] {
  const groups: DayGroup[] = []
  for (const entry of entries) {
    const at = new Date(entry.at)
    const key = toDateKey(at)
    const last = groups.at(-1)
    if (last?.key === key) last.entries.push(entry)
    else groups.push({ key, label: dayLabel(at, now), entries: [entry] })
  }
  return groups
}

// ---------------------------------------------------------------------------
// What
// ---------------------------------------------------------------------------

/** The occurrence an entry targeted, as a local date. */
function occurrenceDate(entry: ActivityEntry): Date | null {
  const { occurrence } = entry
  if (!occurrence) return null
  const date = occurrence.allDay
    ? parseDateKey(occurrence.start)
    : new Date(occurrence.start)
  return date && !Number.isNaN(date.getTime()) ? date : null
}

/** What one change did, when it is the only thing the entry did. */
function describeChange(change: ActivityChange): string {
  switch (change.field) {
    case "title":
      return "renomeou o evento"
    case "time":
      return "mudou o horário"
    case "calendar":
      return "moveu para outro calendário"
    case "recurrence":
      return "mudou a repetição"
    case "description":
      return "editou a descrição"
    default: {
      // Links.
      const { added, removed } = change
      if (added.length > 0 && removed.length > 0) return "alterou os links"
      if (added.length > 0) {
        return added.length === 1 ? "adicionou um link" : "adicionou links"
      }
      return removed.length === 1 ? "removeu um link" : "removeu links"
    }
  }
}

/**
 * What the person did, without them: "mudou o horário", "excluiu a série".
 * The caller puts the actor in front.
 */
export function describeEntry(entry: ActivityEntry, now: Date): string {
  const date = occurrenceDate(entry)
  const day = date ? formatShortDate(date, now) : null

  switch (entry.action) {
    case "created":
      return "criou o evento"
    case "deleted":
      if (entry.scope === "this") {
        return day ? `excluiu a ocorrência de ${day}` : "excluiu uma ocorrência"
      }
      if (entry.scope === "following") {
        return day
          ? `excluiu as ocorrências a partir de ${day}`
          : "excluiu as ocorrências seguintes"
      }
      return entry.scope === "all" ? "excluiu a série" : "excluiu o evento"
    case "restored":
      if (entry.scope === "this") {
        return day
          ? `restaurou a ocorrência de ${day}`
          : "restaurou uma ocorrência"
      }
      if (entry.scope === "following") {
        return day
          ? `restaurou as ocorrências a partir de ${day}`
          : "restaurou as ocorrências seguintes"
      }
      return entry.scope === "all" ? "restaurou a série" : "restaurou o evento"
    default: {
      // Updated.
      const [only] = entry.changes
      return entry.changes.length === 1 && only
        ? describeChange(only)
        : "editou o evento"
    }
  }
}

/**
 * Which occurrences an edit reached, when it was not the whole series: "Só em
 * 12 de dez." or "De 12 de dez. em diante". Deletions and restorations say it
 * in their sentence already, so they have no chip.
 */
export function describeScope(entry: ActivityEntry, now: Date): string | null {
  if (entry.action !== "updated") return null
  const date = occurrenceDate(entry)
  if (!date) return null
  const day = formatShortDate(date, now)
  if (entry.scope === "this") return `Só em ${day}`
  if (entry.scope === "following") return `De ${day} em diante`
  return null
}

const PARTICIPLES: Record<ActivityEntry["action"], string> = {
  created: "Criado",
  updated: "Editado",
  deleted: "Excluído",
  restored: "Restaurado",
}

/** The secondary line of the history row: "Editado por Ana · há 2 min". */
export function describeLatest(
  entry: ActivityEntry,
  viewerId: string | null,
  now: Date
): string {
  return `${PARTICIPLES[entry.action]} por ${actorInSentence(entry.actor, viewerId)} · ${summaryTime(new Date(entry.at), now)}`
}

/** Up to `limit` distinct people, the most recent first (for the avatar stack). */
export function recentActors(
  entries: readonly ActivityEntry[],
  limit: number
): (ActivityActor | null)[] {
  const seen = new Set<string | null>()
  const actors: (ActivityActor | null)[] = []
  for (const { actor } of entries) {
    const id = actor?.id ?? null
    if (seen.has(id)) continue
    seen.add(id)
    actors.push(actor)
    if (actors.length === limit) break
  }
  return actors
}

// ---------------------------------------------------------------------------
// Before → after
// ---------------------------------------------------------------------------

type Span = ReturnType<typeof parseTimes> & { allDay: boolean }

function spanOf(times: WireTimes): Span {
  return { allDay: times.allDay, ...parseTimes(times) }
}

/** The day the span ends on: an all-day end is exclusive. */
function lastDayOf(span: Span): Date {
  return span.allDay ? addDays(span.end, -1) : startOfDay(span.end)
}

function clockRange(span: Span): string {
  return `${formatTime(span.start)} – ${formatTime(span.end)}`
}

function describeSpan(span: Span, now: Date): string {
  const first = startOfDay(span.start)
  const last = lastDayOf(span)
  const firstLabel = formatWeekdayDate(first, now)

  if (isSameDay(first, last)) {
    return `${firstLabel} · ${span.allDay ? "Dia inteiro" : clockRange(span)}`
  }
  const lastLabel = formatWeekdayDate(last, now)
  return span.allDay
    ? `${firstLabel} – ${lastLabel} · Dia inteiro`
    : `${firstLabel}, ${formatTime(span.start)} – ${lastLabel}, ${formatTime(span.end)}`
}

/**
 * A change of time as two short strings. When the event stayed on the same
 * day the "to" side drops the date it would only repeat.
 */
export function describeTimeChange(
  from: WireTimes,
  to: WireTimes,
  now: Date
): { from: string; to: string } {
  const before = spanOf(from)
  const after = spanOf(to)
  const sameSingleDay =
    isSameDay(startOfDay(before.start), lastDayOf(before)) &&
    isSameDay(startOfDay(after.start), lastDayOf(after)) &&
    isSameDay(before.start, after.start)

  return {
    from: describeSpan(before, now),
    to: sameSingleDay
      ? after.allDay
        ? "Dia inteiro"
        : clockRange(after)
      : describeSpan(after, now),
  }
}

/** An anchor as the wire sends it: "YYYY-MM-DD" is a local day, else an instant. */
function parseAnchor(value: string): Date | null {
  const date = DATE_ONLY.test(value) ? parseDateKey(value) : new Date(value)
  return date && !Number.isNaN(date.getTime()) ? date : null
}

/**
 * A repetition rule in words; no rule is "Não repete". `anchor` is the event's
 * start on that side of the change (wire format), which the rule reads its
 * day from. An anchor that cannot be read leaves the rule unnamed.
 */
export function describeRepeat(
  rule: RecurrenceRule | null,
  anchor: string
): string {
  if (!rule) return "Não repete"
  const start = parseAnchor(anchor)
  return start ? describeRule(rule, start) : "Repete"
}
