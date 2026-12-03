import type {
  RecurrenceFreq,
  RecurrenceRule,
  Weekday,
} from "api/calendar-recurrence"

import {
  addDays,
  addMonths,
  parseDateKey,
  startOfDay,
  toDateKey,
} from "./dates"

/**
 * pt-BR copy for recurrence rules, and the small pure helpers the "Repetir"
 * form needs around it (presets, the monthly choices, following the start).
 * Month and weekday names come from Intl so they never drift from the rest
 * of the app.
 */

type RecurrencePresetKey =
  | "none"
  | "daily"
  | "weekdays"
  | "weekly"
  | "monthly-day"
  | "monthly-nth"
  | "monthly-last"
  | "yearly"

export type RecurrencePreset = {
  key: RecurrencePresetKey
  label: string
  /** `null` is "Não se repete". */
  rule: RecurrenceRule | null
}

type Monthly = NonNullable<RecurrenceRule["monthly"]>
type Nth = 1 | 2 | 3 | 4 | -1

const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6]
const BUSINESS_DAYS: readonly Weekday[] = [1, 2, 3, 4, 5]

const weekdayLong = new Intl.DateTimeFormat("pt-BR", { weekday: "long" })
const weekdayShort = new Intl.DateTimeFormat("pt-BR", { weekday: "short" })
const monthLong = new Intl.DateTimeFormat("pt-BR", { month: "long" })
const monthShort = new Intl.DateTimeFormat("pt-BR", { month: "short" })
const fullDate = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "short",
  year: "numeric",
})
const list = new Intl.ListFormat("pt-BR", {
  style: "long",
  type: "conjunction",
})

/** The weekday of a date, narrowed without a cast. */
export function weekdayOf(date: Date): Weekday {
  return WEEKDAYS[date.getDay()] ?? 0
}

const NTHS: readonly Nth[] = [1, 2, 3, 4]

/** The nth for a week index; the 5th (and anything else) is the last. */
function nthOfIndex(index: number): Nth {
  return NTHS[index - 1] ?? -1
}

/** A Sunday (2024-01-07) plus `weekday` days: a reference date per weekday. */
function reference(weekday: Weekday) {
  return new Date(2024, 0, 7 + weekday)
}

/** "quarta-feira" → "quarta"; "sábado" stays. */
function weekdayNoun(weekday: Weekday): string {
  return weekdayLong.format(reference(weekday)).replace(/-feira$/, "")
}

/** "quarta-feira": the full name, for screen readers. */
export function weekdayFullName(weekday: Weekday): string {
  return weekdayLong.format(reference(weekday))
}

/** "qua." */
function weekdayAbbreviation(weekday: Weekday): string {
  return weekdayShort.format(reference(weekday))
}

/** "Q": the first letter, upper case, for the round weekday chips. */
export function weekdayInitial(weekday: Weekday): string {
  return weekdayNoun(weekday).charAt(0).toUpperCase()
}

/** Monday to Friday are feminine ("segunda"), Saturday and Sunday are not. */
function isFeminine(weekday: Weekday) {
  return weekday >= 1 && weekday <= 5
}

/** "1º" for the first, plain numbers after that. */
function dayOfMonth(day: number) {
  return day === 1 ? "1º" : String(day)
}

function monthDay(date: Date, style: "long" | "short") {
  const month = (style === "long" ? monthLong : monthShort).format(date)
  return `${dayOfMonth(date.getDate())} de ${month}`
}

function daysInMonthOf(date: Date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
}

/** 1..5: which weekday-of-the-month the date is ("the 2nd Wednesday"). */
function weekIndex(date: Date) {
  return Math.ceil(date.getDate() / 7)
}

/** Whether no later day of the month shares the date's weekday. */
function isInLastWeek(date: Date) {
  return date.getDate() > daysInMonthOf(date) - 7
}

const ORDINAL_FEMININE: Record<Nth, string> = {
  1: "primeira",
  2: "segunda",
  3: "terceira",
  4: "4ª", // "quarta quarta" would read as a stutter
  [-1]: "última",
}
const ORDINAL_MASCULINE: Record<Nth, string> = {
  1: "primeiro",
  2: "segundo",
  3: "terceiro",
  4: "4º",
  [-1]: "último",
}

/** "na primeira quarta", "no último sábado" */
function nthPhrase(start: Date, nth: Nth) {
  const weekday = weekdayOf(start)
  const feminine = isFeminine(weekday)
  const ordinal = (feminine ? ORDINAL_FEMININE : ORDINAL_MASCULINE)[nth]
  return `${feminine ? "na" : "no"} ${ordinal} ${weekdayNoun(weekday)}`
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The nth (or last) weekday options the start allows, in order. */
function monthlyNths(start: Date): Nth[] {
  const nths: Nth[] = []
  const nth = nthOfIndex(weekIndex(start))
  if (nth !== -1) nths.push(nth)
  if (isInLastWeek(start)) nths.push(-1)
  return nths
}

export type MonthlyChoice = {
  /** "day" or the nth, for keys and comparisons. */
  key: "day" | Nth
  /** "No dia 3", "Na primeira quarta" */
  label: string
  monthly: Monthly
}

/**
 * What a monthly rule can follow for this start: its day of the month, and
 * its nth weekday (the 1st to 4th, and "last" in the last seven days).
 * `current` is appended when the rule already uses an nth the start does not
 * offer, so an existing rule never loses its selected option.
 */
export function monthlyChoices(
  start: Date,
  current?: RecurrenceRule["monthly"]
): MonthlyChoice[] {
  const choices: MonthlyChoice[] = [
    {
      key: "day",
      label: `No dia ${dayOfMonth(start.getDate())}`,
      monthly: { kind: "day" },
    },
  ]
  const nths = monthlyNths(start)
  if (current?.kind === "weekday" && !nths.includes(current.nth)) {
    nths.push(current.nth)
  }
  for (const nth of nths) {
    choices.push({
      key: nth,
      label: capitalize(nthPhrase(start, nth)),
      monthly: { kind: "weekday", nth },
    })
  }
  return choices
}

function sortedWeekdays(days: readonly Weekday[]): Weekday[] {
  return [...new Set(days)].toSorted((a, b) => a - b)
}

function sameDays(a: readonly Weekday[], b: readonly Weekday[]) {
  return a.length === b.length && a.every((day, index) => day === b[index])
}

/** The weekly rule's days; with none given, the start's own weekday. */
function weeklyDays(rule: RecurrenceRule, start: Date): Weekday[] {
  return rule.byWeekday?.length
    ? sortedWeekdays(rule.byWeekday)
    : [weekdayOf(start)]
}

/**
 * The menu of the "Repetir" field for a start: "Não se repete" first, then
 * only presets that make sense for it. Timed and all-day events share the
 * same presets today, hence the unused flag; it stays in the signature so a
 * future all-day difference (say, no hourly presets) needs no caller change.
 */
export function recurrencePresets(
  start: Date,
  _allDay: boolean
): RecurrencePreset[] {
  const weekday = weekdayOf(start)
  const noun = weekdayNoun(weekday)
  const presets: RecurrencePreset[] = [
    { key: "none", label: "Não se repete", rule: null },
    {
      key: "daily",
      label: "Todo dia",
      rule: { freq: "daily", interval: 1, ends: { kind: "never" } },
    },
    {
      key: "weekdays",
      label: "Todos os dias úteis (seg. a sex.)",
      rule: {
        freq: "weekly",
        interval: 1,
        byWeekday: [...BUSINESS_DAYS],
        ends: { kind: "never" },
      },
    },
    {
      key: "weekly",
      label: `${isFeminine(weekday) ? "Toda" : "Todo"} ${noun}`,
      rule: {
        freq: "weekly",
        interval: 1,
        byWeekday: [weekday],
        ends: { kind: "never" },
      },
    },
    {
      key: "monthly-day",
      label: `Todo mês no dia ${start.getDate()}`,
      rule: {
        freq: "monthly",
        interval: 1,
        monthly: { kind: "day" },
        ends: { kind: "never" },
      },
    },
  ]

  for (const nth of monthlyNths(start)) {
    presets.push({
      key: nth === -1 ? "monthly-last" : "monthly-nth",
      label: `Todo mês ${nthPhrase(start, nth)}`,
      rule: {
        freq: "monthly",
        interval: 1,
        monthly: { kind: "weekday", nth },
        ends: { kind: "never" },
      },
    })
  }

  presets.push({
    key: "yearly",
    label: `Todo ano em ${monthDay(start, "long")}`,
    rule: { freq: "yearly", interval: 1, ends: { kind: "never" } },
  })
  return presets
}

/**
 * The preset a rule is exactly (null is "Não se repete"), or null when it is
 * custom. Compared by meaning, not shape: a weekly rule without `byWeekday`
 * is the start's weekday, and a monthly rule without `monthly` is "day".
 */
export function matchPreset(
  rule: RecurrenceRule | null,
  start: Date
): RecurrencePreset | null {
  const presets = recurrencePresets(start, false)
  if (rule === null) return presets[0] ?? null
  if (rule.interval !== 1 || rule.ends.kind !== "never") return null

  let key: RecurrencePresetKey | null = null
  if (rule.freq === "daily") key = "daily"
  else if (rule.freq === "yearly") key = "yearly"
  else if (rule.freq === "weekly") {
    const days = weeklyDays(rule, start)
    if (sameDays(days, BUSINESS_DAYS)) key = "weekdays"
    else if (sameDays(days, [weekdayOf(start)])) key = "weekly"
  } else if (rule.monthly?.kind === "weekday") {
    const { nth } = rule.monthly
    if (nth === -1) key = "monthly-last"
    else if (nth === weekIndex(start)) key = "monthly-nth"
  } else {
    key = "monthly-day"
  }
  return presets.find((preset) => preset.key === key) ?? null
}

const UNITS: Record<RecurrenceFreq, readonly [string, string]> = {
  daily: ["dia", "dias"],
  weekly: ["semana", "semanas"],
  monthly: ["mês", "meses"],
  yearly: ["ano", "anos"],
}

/** "dia"/"dias", "semana"/"semanas", "mês"/"meses", "ano"/"anos" */
export function unitLabel(freq: RecurrenceFreq, interval: number): string {
  const [one, many] = UNITS[freq]
  return interval === 1 ? one : many
}

/** "às seg. e qua.", "aos sáb. e dom.", "em seg. e sáb." */
function weekdayList(days: readonly Weekday[]) {
  const names = list.format(days.map(weekdayAbbreviation))
  if (days.every(isFeminine)) return `às ${names}`
  if (days.every((day) => !isFeminine(day))) return `aos ${names}`
  return `em ${names}`
}

function describeBase(rule: RecurrenceRule, start: Date): string {
  const { interval } = rule
  const every = (unit: string) =>
    interval === 1
      ? `Todo ${unit}`
      : `A cada ${interval} ${unitLabel(rule.freq, interval)}`

  switch (rule.freq) {
    case "daily":
      return interval === 1 ? "Todo dia" : `A cada ${interval} dias`
    case "weekly": {
      const days = weeklyDays(rule, start)
      const [day] = days
      if (days.length === 1 && day !== undefined) {
        const noun = weekdayNoun(day)
        if (interval === 1)
          return `${isFeminine(day) ? "Toda" : "Todo"} ${noun}`
        return `A cada ${interval} semanas ${isFeminine(day) ? "na" : "no"} ${noun}`
      }
      if (sameDays(days, WEEKDAYS)) {
        return interval === 1
          ? "Todo dia"
          : `A cada ${interval} semanas, todos os dias`
      }
      if (sameDays(days, BUSINESS_DAYS)) {
        return interval === 1
          ? "Todos os dias úteis"
          : `A cada ${interval} semanas nos dias úteis`
      }
      return `${interval === 1 ? "Toda semana" : `A cada ${interval} semanas`} ${weekdayList(days)}`
    }
    case "monthly": {
      const where =
        rule.monthly?.kind === "weekday"
          ? nthPhrase(start, rule.monthly.nth)
          : `no dia ${dayOfMonth(start.getDate())}`
      return `${interval === 1 ? "Todo mês" : `A cada ${interval} meses`} ${where}`
    }
    default:
      return `${every("ano")} em ${monthDay(start, "short")}`
  }
}

function describeEnds(rule: RecurrenceRule): string {
  switch (rule.ends.kind) {
    case "never":
      return ""
    case "until": {
      const day = parseDateKey(rule.ends.date)
      return `, até ${day ? fullDate.format(day) : rule.ends.date}`
    }
    default:
      return `, ${rule.ends.count} ${rule.ends.count === 1 ? "vez" : "vezes"}`
  }
}

/**
 * One line for any rule: "Toda quarta", "A cada 2 semanas às seg. e qua.,
 * até 31 de dez. de 2026", "Todo mês na última sexta, 10 vezes".
 */
export function describeRule(rule: RecurrenceRule, start: Date): string {
  return `${describeBase(rule, start)}${describeEnds(rule)}`
}

/**
 * Keeps a rule matching a new start. A weekly rule that only had the old
 * start's weekday moves to the new one, and a monthly nth rule that was the
 * old start's nth ("the 2nd Wednesday", or "last") becomes the new start's.
 * The alternative, leaving the rule alone, would make the first occurrence
 * the odd one out every time someone just moves the event's day. Anything the
 * person set apart from the start (several weekdays, another nth) is theirs
 * and stays. An end date the new start has passed moves with it, keeping
 * the span, so the series never ends before it begins. Returns the same
 * object when nothing changes.
 */
export function followStart(
  rule: RecurrenceRule,
  from: Date,
  to: Date
): RecurrenceRule {
  return followUntil(followPattern(rule, from, to), from, to)
}

function followUntil(
  rule: RecurrenceRule,
  from: Date,
  to: Date
): RecurrenceRule {
  if (rule.ends.kind !== "until") return rule
  const until = parseDateKey(rule.ends.date)
  const first = startOfDay(to)
  if (!until || until.getTime() >= first.getTime()) return rule
  const days = Math.round(
    (first.getTime() - startOfDay(from).getTime()) / 86_400_000
  )
  const moved = addDays(until, Math.max(days, 0))
  const date = toDateKey(moved < first ? first : moved)
  return { ...rule, ends: { kind: "until", date } }
}

function followPattern(
  rule: RecurrenceRule,
  from: Date,
  to: Date
): RecurrenceRule {
  if (rule.freq === "weekly" && rule.byWeekday?.length === 1) {
    const [only] = rule.byWeekday
    if (only === from.getDay() && only !== to.getDay()) {
      return { ...rule, byWeekday: [weekdayOf(to)] }
    }
    return rule
  }

  if (rule.freq === "monthly" && rule.monthly?.kind === "weekday") {
    const { nth } = rule.monthly
    const wasLast = nth === -1 && isInLastWeek(from)
    const wasIndex = nth === weekIndex(from)
    if (!wasLast && !wasIndex) return rule

    const next: Nth =
      wasLast && isInLastWeek(to) ? -1 : nthOfIndex(weekIndex(to))
    return next === nth
      ? rule
      : { ...rule, monthly: { kind: "weekday", nth: next } }
  }

  return rule
}

/** The rule "Personalizar…" starts from when there is none yet. */
export function defaultCustomRule(start: Date): RecurrenceRule {
  return {
    freq: "weekly",
    interval: 1,
    byWeekday: [weekdayOf(start)],
    ends: { kind: "never" },
  }
}

/**
 * The rule with another unit, carrying the interval and the ending and
 * resetting the parts that belong to one unit only.
 */
export function withFrequency(
  rule: RecurrenceRule,
  freq: RecurrenceFreq,
  start: Date
): RecurrenceRule {
  const { interval, ends } = rule
  if (freq === "weekly") {
    return { freq, interval, byWeekday: [weekdayOf(start)], ends }
  }
  if (freq === "monthly") {
    return { freq, interval, monthly: { kind: "day" }, ends }
  }
  return { freq, interval, ends }
}

/**
 * A reasonable first "until" for the rule, as a "YYYY-MM-DD": long enough
 * to hold several occurrences, whatever the unit.
 */
export function defaultUntil(freq: RecurrenceFreq, start: Date): string {
  const months = { daily: 1, weekly: 3, monthly: 12, yearly: 36 }[freq]
  return toDateKey(addMonths(start, months))
}
