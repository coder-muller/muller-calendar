import { createHash } from "node:crypto"

import ICAL from "ical.js"

import { normalizeLink } from "../links"
import {
  expandSeries,
  isOccurrence,
  isValidTimeZone,
  MAXIMUM_EXDATES,
  MAXIMUM_RECURRENCE_COUNT,
  MAXIMUM_RECURRENCE_INTERVAL,
  offsetAt,
  recurrenceRuleSchema,
  wallClockToInstant,
  type RecurrenceRule,
  type SeriesInput,
  type Weekday,
} from "../recurrence"
import {
  EVENT_DESCRIPTION_MAX,
  EVENT_TITLE_MAX,
  MAXIMUM_EVENT_LINKS,
} from "../shared"
import { formatDateOnly, resolveEventTimes } from "../time"
import {
  findVideoLinks,
  htmlToText,
  stripConferenceBlock,
  truncateWithEllipsis,
  unescapeText,
} from "./ical-text"
import {
  MAXIMUM_IMPORT_EVENTS,
  type ImportAdjustments,
  type ImportEvent,
  type ImportSkipped,
  type ImportSkipReason,
  type ParsedCalendar,
  type ParseIcsResult,
} from "./types"

/**
 * Google Calendar .ics export -> the app's event model. Every VEVENT ends up
 * in exactly one place: an imported event/override, `skipped` (with a
 * reason), a cancelled count, or (a cancelled occurrence of a series we
 * kept) an exdate. Series are only kept when our engine reproduces the dates
 * of the original RRULE exactly (see `verifySeries`).
 */

const DAY_MS = 24 * 60 * 60 * 1000
const MINUTE_MS = 60 * 1000
const MINIMUM_DURATION_MS = 15 * MINUTE_MS
const UNTITLED = "(Sem título)"
/**
 * Verification window and size: first 500 occurrences within 5 years. Each
 * series costs about VERIFY_LIMIT iterations in two engines, so this bounds
 * the work of a 20k-series file; a divergence past the 500th occurrence (far
 * beyond a year for anything but daily rules) goes unchecked.
 */
const VERIFY_LIMIT = 500
const VERIFY_YEARS_MS = 5 * 366 * DAY_MS
/** Hard cap on occurrences walked to place an UNTIL day (no time window). */
const UNTIL_LIMIT = 100_000

// ---------------------------------------------------------------------------
// jCal access (what `ICAL.parse` returns)
// ---------------------------------------------------------------------------

type JProp = [string, Record<string, unknown>, string, ...unknown[]]
type JComp = [string, JProp[], JComp[]]

type Rec = {
  index: number
  props: Map<string, JProp[]>
  uid: string | null
  cancelled: boolean
  isOverride: boolean
  texts?: Texts
}

function propsOf(vevent: JComp): Map<string, JProp[]> {
  const map = new Map<string, JProp[]>()
  for (const prop of vevent[1]) {
    const same = map.get(prop[0])
    if (same) same.push(prop)
    else map.set(prop[0], [prop])
  }
  return map
}

function stringOf(prop: JProp | undefined): string | null {
  const value = prop?.[3]
  return typeof value === "string" ? value : null
}

/** TEXT value; ical.js unescapes the known types, not the X- ones. */
function textOf(prop: JProp | undefined): string | null {
  const value = stringOf(prop)
  if (value === null) return null
  return prop?.[2] === "unknown" ? unescapeText(value) : value
}

function isComponent(value: unknown): value is JComp {
  return (
    Array.isArray(value) &&
    typeof value[0] === "string" &&
    Array.isArray(value[1]) &&
    Array.isArray(value[2])
  )
}

function parseJcal(text: string): JComp[] | null {
  const parsed: unknown = ICAL.parse(text)
  if (!Array.isArray(parsed)) return null
  const components: unknown[] =
    typeof parsed[0] === "string" ? [parsed] : parsed
  const calendars = components.filter(
    (component): component is JComp =>
      isComponent(component) && component[0].toLowerCase() === "vcalendar"
  )
  return calendars.length > 0 ? calendars : null
}

const isBegin = (line: string) => /^BEGIN:VEVENT/i.test(line)
const isEnd = (line: string) => /^END:VEVENT/i.test(line)

type Salvaged = { calendars: JComp[]; unreadable: ImportSkipped[] }

/**
 * One broken line makes ical.js throw for the whole file: retry one VEVENT at
 * a time. A single linear pass over the lines; a BEGIN:VEVENT that is never
 * closed (before the next BEGIN or the end) is not an event.
 */
function salvage(text: string): Salvaged | null {
  const lines = text.split(/\r\n|\n|\r/)
  const firstLine = lines.findIndex(isBegin)
  const header = (firstLine < 0 ? lines : lines.slice(0, firstLine)).join(
    "\r\n"
  )
  let calendar: JComp | undefined
  try {
    calendar = parseJcal(`${header}\r\nEND:VCALENDAR\r\n`)?.[0]
  } catch {
    return null
  }
  if (!calendar) return null

  const blocks: string[][] = []
  let open = -1
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    if (isBegin(line)) {
      open = index
    } else if (isEnd(line) && open >= 0) {
      blocks.push(lines.slice(open, index + 1))
      open = -1
    }
  }

  const unreadable: ImportSkipped[] = []
  for (const block of blocks) {
    const body = block.join("\r\n")
    try {
      const parsed = parseJcal(
        `BEGIN:VCALENDAR\r\n${body}\r\nEND:VCALENDAR\r\n`
      )
      const vevent = parsed?.[0]?.[2][0]
      if (vevent) calendar[2].push(vevent)
      else throw new Error("empty")
    } catch {
      const summary = /^SUMMARY[^:\n]*:(.*)$/im.exec(body)?.[1]?.trim()
      unreadable.push({
        title: summary || UNTITLED,
        start: null,
        reason: "invalid_time",
        detail: "unreadable event",
      })
    }
  }
  return { calendars: [calendar], unreadable }
}

// ---------------------------------------------------------------------------
// Wall clocks and instants
// ---------------------------------------------------------------------------

type Wall = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  /** VALUE=DATE */
  date: boolean
  utc: boolean
  tzid: string | null
}

const WALL = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(Z)?)?$/

function utcMs(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0
) {
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  date.setUTCHours(hour, minute, second, 0)
  return date.getTime()
}

function parseWallString(value: unknown, tzid: unknown): Wall | null {
  if (typeof value !== "string") return null
  const match = WALL.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4] ?? 0)
  const minute = Number(match[5] ?? 0)
  const second = Number(match[6] ?? 0)
  const date = match[4] === undefined
  const check = new Date(0)
  check.setUTCFullYear(year, month - 1, day)
  if (
    month < 1 ||
    month > 12 ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null
  }
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    date,
    utc: match[7] === "Z",
    tzid: typeof tzid === "string" && tzid !== "" ? tzid : null,
  }
}

function parseWall(prop: JProp | undefined, value?: unknown): Wall | null {
  if (!prop) return null
  return parseWallString(value ?? prop[3], prop[1].tzid)
}

function wallMs(wall: Wall) {
  return utcMs(
    wall.year,
    wall.month,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second
  )
}

type Context = {
  /** Zone floating times (and UTC-start series) are read in. */
  defaultZone: string
  vtimezone(tzid: string): ICAL.Timezone | null
}

function createContext(calendar: JComp, defaultZone: string): Context {
  let zones: Map<string, ICAL.Timezone> | undefined
  return {
    defaultZone,
    vtimezone(tzid) {
      if (!zones) {
        zones = new Map()
        for (const component of calendar[2]) {
          if (component[0].toLowerCase() !== "vtimezone") continue
          try {
            const id = stringOf(propsOf(component).get("tzid")?.[0])
            if (id) {
              zones.set(id, new ICAL.Timezone(new ICAL.Component(component)))
            }
          } catch {
            // a broken VTIMEZONE only affects events that use it
          }
        }
      }
      return zones.get(tzid) ?? null
    },
  }
}

/** The instant of a wall clock; `floatingZone` reads times without a zone. */
function toInstant(
  wall: Wall,
  context: Context,
  floatingZone: string = context.defaultZone
): number | null {
  const ms = wallMs(wall)
  if (wall.date || wall.utc) return ms
  if (wall.tzid !== null) {
    if (isValidTimeZone(wall.tzid)) return wallClockToInstant(wall.tzid, ms)
    const zone = context.vtimezone(wall.tzid)
    if (!zone) return null
    try {
      const time = ICAL.Time.fromData(
        {
          year: wall.year,
          month: wall.month,
          day: wall.day,
          hour: wall.hour,
          minute: wall.minute,
          second: wall.second,
        },
        zone
      )
      const seconds = time.toUnixTime()
      return Number.isFinite(seconds) ? seconds * 1000 : null
    } catch {
      return null
    }
  }
  return wallClockToInstant(floatingZone, ms)
}

function parseDuration(value: unknown): number | null {
  if (typeof value !== "string") return null
  const match =
    /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
      value
    )
  if (!match) return null
  const weeks = Number(match[2] ?? 0)
  const days = Number(match[3] ?? 0)
  const hours = Number(match[4] ?? 0)
  const minutes = Number(match[5] ?? 0)
  const seconds = Number(match[6] ?? 0)
  const ms =
    (weeks * 7 + days) * DAY_MS +
    hours * 60 * MINUTE_MS +
    minutes * MINUTE_MS +
    seconds * 1000
  return match[1] === "-" ? -ms : ms
}

// ---------------------------------------------------------------------------
// Texts and links
// ---------------------------------------------------------------------------

type Texts = {
  title: string
  description: string | null
  links: string[]
  titleTruncated: boolean
  descriptionTruncated: boolean
  linksDropped: number
}

/** First `max` UTF-16 units, never ending on half a surrogate pair. */
function capUnits(text: string, max: number) {
  if (text.length <= max) return text
  const last = text.charCodeAt(max - 1)
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? max - 1 : max)
}

function buildTexts(props: Map<string, JProp[]>): Texts {
  const rawTitle = (textOf(props.get("summary")?.[0]) ?? "")
    .replace(/\s+/g, " ")
    .trim()
  const title = truncateWithEllipsis(rawTitle || UNTITLED, EVENT_TITLE_MAX)

  // Only EVENT_DESCRIPTION_MAX characters survive, so a huge DESCRIPTION is
  // cut before conversion (markup can shrink it, hence the 4x margin).
  const fullDescription = textOf(props.get("description")?.[0]) ?? ""
  const rawLimit = EVENT_DESCRIPTION_MAX * 4
  const rawDescription = capUnits(fullDescription, rawLimit)
  const stripped = stripConferenceBlock(htmlToText(rawDescription))
  const description = truncateWithEllipsis(stripped.text, EVENT_DESCRIPTION_MAX)
  const descriptionCut =
    description.truncated || rawDescription.length < fullDescription.length

  const candidates = [
    textOf(props.get("x-google-conference")?.[0]),
    stripped.meetLink,
    textOf(props.get("url")?.[0]),
    ...findVideoLinks(stripped.text),
  ]
  const links: string[] = []
  let linksDropped = 0
  for (const candidate of candidates) {
    if (candidate === null || candidate.trim() === "") continue
    const link = normalizeLink(candidate)
    if (link === null) linksDropped++
    else if (links.includes(link)) continue
    else if (links.length >= MAXIMUM_EVENT_LINKS) linksDropped++
    else links.push(link)
  }

  return {
    title: title.text,
    description: description.text === "" ? null : description.text,
    links,
    titleTruncated: title.truncated,
    descriptionTruncated: descriptionCut,
    linksDropped,
  }
}

function textsOf(rec: Rec): Texts {
  rec.texts ??= buildTexts(rec.props)
  return rec.texts
}

// ---------------------------------------------------------------------------
// Times of one VEVENT
// ---------------------------------------------------------------------------

type Times = {
  allDay: boolean
  startsAt: Date
  endsAt: Date
  start: Wall
  extended: boolean
}

type Failure = {
  ok: false
  reason: ImportSkipReason
  detail?: string
  start: string | null
}

function startLabel(allDay: boolean, ms: number | null) {
  if (ms === null || Number.isNaN(ms)) return null
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return null
  return allDay ? formatDateOnly(date) : date.toISOString()
}

function resolveTimes(
  rec: Rec,
  context: Context
): ({ ok: true } & Times) | Failure {
  const startProp = rec.props.get("dtstart")?.[0]
  const start = parseWall(startProp)
  if (!start) {
    return {
      ok: false,
      reason: "invalid_time",
      detail: "missing or unreadable DTSTART",
      start: null,
    }
  }
  const allDay = start.date
  const startMs = toInstant(start, context)
  if (startMs === null) {
    return {
      ok: false,
      reason: "invalid_time",
      detail: `unknown time zone ${start.tzid ?? ""}`.trim(),
      start: null,
    }
  }
  const fail = (detail: string): Failure => ({
    ok: false,
    reason: "invalid_time",
    detail,
    start: startLabel(allDay, startMs),
  })

  let endMs: number
  let endWall: Wall | null = null
  const endProp = rec.props.get("dtend")?.[0]
  const durationProp = rec.props.get("duration")?.[0]
  if (endProp) {
    const end = parseWall(endProp)
    if (!end) return fail("unreadable DTEND")
    endWall = end
    if (end.date !== allDay) return fail("DTSTART and DTEND differ in kind")
    // A floating end follows the start's own zone, as the spec asks.
    const floatingZone =
      start.tzid && isValidTimeZone(start.tzid) ? start.tzid : undefined
    const instant = toInstant(end, context, floatingZone)
    if (instant === null) return fail("unknown time zone in DTEND")
    endMs = instant
  } else if (durationProp) {
    const duration = parseDuration(stringOf(durationProp))
    if (duration === null) return fail("unreadable DURATION")
    endMs =
      startMs + (allDay ? Math.ceil(duration / DAY_MS) * DAY_MS : duration)
  } else {
    endMs = allDay ? startMs + DAY_MS : startMs
  }

  // A start inside a DST gap moves forward past the end: keep the wall length.
  if (!allDay && endMs <= startMs && endWall && !start.utc && !endWall.utc) {
    const length = wallMs(endWall) - wallMs(start)
    if (length > 0) endMs = startMs + length
  }

  let extended = false
  if (allDay) {
    if (endMs < startMs) return fail("end before start")
    if (endMs === startMs) endMs = startMs + DAY_MS
  } else {
    if (endMs < startMs) return fail("end before start")
    if (endMs === startMs) {
      endMs = startMs + MINIMUM_DURATION_MS
      extended = true
    }
  }

  const startDate = new Date(startMs)
  const endDate = new Date(endMs)
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return fail("date out of range")
  }
  const resolved = resolveEventTimes({
    allDay,
    start: allDay ? formatDateOnly(startDate) : startDate.toISOString(),
    end: allDay
      ? formatDateOnly(new Date(endMs - DAY_MS))
      : endDate.toISOString(),
  })
  if (!resolved.ok) {
    return {
      ok: false,
      reason:
        resolved.reason === "EVENT_TOO_LONG" ? "too_long" : "invalid_time",
      start: startLabel(allDay, startMs),
    }
  }
  return {
    ok: true,
    allDay,
    startsAt: resolved.startsAt,
    endsAt: resolved.endsAt,
    start,
    extended,
  }
}

// ---------------------------------------------------------------------------
// RRULE -> RecurrenceRule
// ---------------------------------------------------------------------------

type Recur = Record<string, unknown>

const ALLOWED_PARTS = new Set([
  "freq",
  "interval",
  "count",
  "until",
  "wkst",
  "byday",
  "bymonthday",
  "bymonth",
  "bysetpos",
])

const WEEKDAY_BY_INDEX: Weekday[] = [0, 1, 2, 3, 4, 5, 6]

const WEEKDAYS: Record<string, Weekday> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
}

function asList(value: unknown): unknown[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

function numbers(value: unknown): number[] | null {
  const result = asList(value).map(Number)
  return result.every((entry) => Number.isInteger(entry)) ? result : null
}

function isRecur(value: unknown): value is Recur {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** The RRULE as written, e.g. "FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20260630T025959Z". */
function recurText(recur: Recur) {
  return Object.entries(recur)
    .map(([part, value]) => {
      const text = asList(value)
        .map((entry) =>
          part === "wkst" && typeof entry === "number"
            ? (WEEKDAY_NAMES[entry - 1] ?? String(entry))
            : entry
        )
        .map((entry) =>
          part === "until" && typeof entry === "string"
            ? entry.replace(/[-:]/g, "")
            : String(entry)
        )
        .join(",")
      return `${part.toUpperCase()}=${text}`
    })
    .join(";")
}

function icalFrequency(value: unknown) {
  switch (typeof value === "string" ? value.toUpperCase() : "") {
    case "DAILY":
      return "DAILY"
    case "WEEKLY":
      return "WEEKLY"
    case "MONTHLY":
      return "MONTHLY"
    case "YEARLY":
      return "YEARLY"
    default:
      return undefined
  }
}

const WEEKDAY_NAMES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"]

/** ical.js keeps WKST as a number, 1 (Sunday) .. 7; text names are accepted too. */
function icalWeekStart(value: unknown) {
  if (typeof value === "number" && value >= 1 && value <= 7) return value
  const weekday =
    typeof value === "string" ? WEEKDAYS[value.toUpperCase()] : undefined
  return weekday === undefined ? undefined : weekday + 1
}

/** ical.js' view of a mapped RRULE (UNTIL is checked by `firstDifference`). */
function toIcalRecur(recur: Recur) {
  const freq = icalFrequency(recur.freq)
  const byday = asList(recur.byday).map(String)
  const bymonthday = numbers(recur.bymonthday) ?? []
  const bymonth = numbers(recur.bymonth) ?? []
  const bysetpos = numbers(recur.bysetpos) ?? []
  // Parts that are absent are left out: ical.js reads `undefined` as present.
  const data: Parameters<typeof ICAL.Recur.fromData>[0] = {
    freq,
    interval: Number(recur.interval ?? 1),
  }
  if (recur.count !== undefined) data.count = Number(recur.count)
  const wkst = icalWeekStart(recur.wkst)
  if (wkst !== undefined) data.wkst = wkst
  if (byday.length > 0) data.byday = byday
  if (bymonthday.length > 0) data.bymonthday = bymonthday
  if (bymonth.length > 0) data.bymonth = bymonth
  if (bysetpos.length > 0) data.bysetpos = bysetpos
  return ICAL.Recur.fromData(data)
}

type MapFailure = { reason: ImportSkipReason; detail: string }

type LocalStart = { day: number; month: number; weekday: Weekday }

function localStart(times: Times, zone: string | null): LocalStart {
  const ms = times.startsAt.getTime()
  const local = new Date(ms + (zone === null ? 0 : offsetAt(zone, ms)))
  return {
    day: local.getUTCDate(),
    month: local.getUTCMonth() + 1,
    weekday: WEEKDAY_BY_INDEX[local.getUTCDay()] ?? 0,
  }
}

function endOf(
  recur: Recur,
  times: Times,
  zone: string | null,
  startZone: string
): RecurrenceRule["ends"] | string | null {
  const count = recur.count
  const until = recur.until
  if (count !== undefined && until !== undefined) return null
  if (count !== undefined) {
    const value = Number(count)
    if (!Number.isInteger(value) || value < 1) return null
    if (value > MAXIMUM_RECURRENCE_COUNT) return null
    return { kind: "count", count: value }
  }
  if (until !== undefined) {
    const wall = parseWallString(until, null)
    if (!wall) return null
    let day = `${String(wall.year).padStart(4, "0")}-${String(wall.month).padStart(2, "0")}-${String(wall.day).padStart(2, "0")}`
    if (!wall.date && !times.allDay && zone !== null) {
      // The rule's UNTIL is an instant, ours a local day: the day of the last
      // occurrence that starts at or before it (the start's own day if none),
      // however long the series is.
      const untilMs = untilInstant(until, times, startZone)
      if (untilMs === null) {
        if (wall.utc) {
          const instant = wallMs(wall)
          day = formatDateOnly(new Date(instant + offsetAt(zone, instant)))
        }
      } else {
        const walked = walkReferences(
          recur,
          times,
          startZone,
          untilMs,
          UNTIL_LIMIT,
          Infinity
        )
        const last = walked.starts.at(-1)
        if (!walked.complete || last === undefined) {
          return "UNTIL too far from the start to place its last day"
        }
        day = formatDateOnly(new Date(last + offsetAt(zone, last)))
      }
    }
    return { kind: "until", date: day }
  }
  return { kind: "never" }
}

function mapRule(
  recur: Recur,
  times: Times,
  zone: string | null,
  startZone: string
): { rule: RecurrenceRule } | MapFailure {
  const unsupported = (why: string): MapFailure => ({
    reason: "unsupported_recurrence",
    detail: `${recurText(recur)} (${why})`,
  })
  for (const key of Object.keys(recur)) {
    if (!ALLOWED_PARTS.has(key)) return unsupported(key.toUpperCase())
  }

  const freq = typeof recur.freq === "string" ? recur.freq.toUpperCase() : ""
  const interval = Number(recur.interval ?? 1)
  if (
    !Number.isInteger(interval) ||
    interval < 1 ||
    interval > MAXIMUM_RECURRENCE_INTERVAL
  ) {
    return unsupported("INTERVAL")
  }
  const ends = endOf(recur, times, zone, startZone)
  if (ends === null) return unsupported("COUNT/UNTIL")
  if (typeof ends === "string") return unsupported(ends)

  const byday: Array<{ n: number | null; weekday: Weekday }> = []
  for (const entry of asList(recur.byday)) {
    const match = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/i.exec(String(entry))
    const weekday = match?.[2] ? WEEKDAYS[match[2].toUpperCase()] : undefined
    if (!match || weekday === undefined) return unsupported("BYDAY")
    byday.push({ n: match[1] === undefined ? null : Number(match[1]), weekday })
  }
  const bymonthday = numbers(recur.bymonthday)
  const bymonth = numbers(recur.bymonth)
  const bysetpos = numbers(recur.bysetpos)
  if (!bymonthday || !bymonth || !bysetpos) return unsupported("BY*")

  const start = localStart(times, zone)
  let rule: RecurrenceRule
  switch (freq) {
    case "DAILY":
      if (
        byday.length + bymonthday.length + bymonth.length + bysetpos.length >
        0
      ) {
        return unsupported("BY* on DAILY")
      }
      rule = { freq: "daily", interval, ends }
      break
    case "WEEKLY": {
      if (bymonthday.length + bymonth.length + bysetpos.length > 0) {
        return unsupported("BY* on WEEKLY")
      }
      if (byday.some((entry) => entry.n !== null)) {
        return unsupported("ordinal BYDAY on WEEKLY")
      }
      const weekdays = byday.map((entry) => entry.weekday)
      rule = {
        freq: "weekly",
        interval,
        byWeekday: weekdays.length > 0 ? weekdays : [start.weekday],
        ends,
      }
      break
    }
    case "MONTHLY": {
      if (bymonth.length > 0) return unsupported("BYMONTH on MONTHLY")
      if (byday.length === 0) {
        if (bysetpos.length > 0) return unsupported("BYSETPOS")
        if (
          bymonthday.length > 1 ||
          (bymonthday.length === 1 && bymonthday[0] !== start.day)
        ) {
          return unsupported("BYMONTHDAY")
        }
        rule = { freq: "monthly", interval, monthly: { kind: "day" }, ends }
        break
      }
      const [only] = byday
      if (byday.length !== 1 || !only || bymonthday.length > 0) {
        return unsupported("BYDAY")
      }
      if (only.weekday !== start.weekday) return unsupported("BYDAY weekday")
      const nth = only.n ?? (bysetpos.length === 1 ? bysetpos[0] : undefined)
      if (only.n !== null && bysetpos.length > 0) return unsupported("BYSETPOS")
      if (nth !== 1 && nth !== 2 && nth !== 3 && nth !== 4 && nth !== -1) {
        return unsupported("BYDAY position")
      }
      rule = {
        freq: "monthly",
        interval,
        monthly: { kind: "weekday", nth },
        ends,
      }
      break
    }
    case "YEARLY":
      if (byday.length > 0 || bysetpos.length > 0) {
        return unsupported("BYDAY/BYSETPOS on YEARLY")
      }
      if (
        bymonth.length > 1 ||
        (bymonth.length === 1 && bymonth[0] !== start.month) ||
        bymonthday.length > 1 ||
        (bymonthday.length === 1 && bymonthday[0] !== start.day)
      ) {
        return unsupported("BYMONTH/BYMONTHDAY")
      }
      rule = { freq: "yearly", interval, ends }
      break
    default:
      return unsupported(`FREQ=${freq}`)
  }

  const parsed = recurrenceRuleSchema.safeParse(rule)
  if (!parsed.success) return unsupported("invalid rule")
  return { rule: parsed.data }
}

function zoneOfStart(times: Times, context: Context) {
  const start = times.start
  return start.tzid && isValidTimeZone(start.tzid)
    ? start.tzid
    : context.defaultZone
}

/** The RRULE's UNTIL as an instant (ical.js would read it as UTC against a zoned DTSTART). */
function untilInstant(
  until: unknown,
  times: Times,
  startZone: string
): number | null {
  const start = times.start
  const wall = parseWallString(until, null)
  if (!wall) return null
  if (wall.date) {
    const endOfDay = utcMs(wall.year, wall.month, wall.day, 23, 59, 59)
    return times.allDay || start.utc
      ? endOfDay
      : wallClockToInstant(startZone, endOfDay)
  }
  if (wall.utc || times.allDay) return wallMs(wall)
  return wallClockToInstant(startZone, wallMs(wall))
}

/**
 * Start instants of the original RRULE according to ical.js (exceptions
 * ignored): at most `limit`, inside the verification window, UNTIL (an
 * instant, `Infinity` for none) applied after the first one.
 */
function referenceStarts(
  recur: Recur,
  times: Times,
  startZone: string,
  untilMs: number
): number[] {
  return walkReferences(recur, times, startZone, untilMs).starts
}

/** `complete` is false when `limit` or the iteration cap stopped the walk. */
function walkReferences(
  recur: Recur,
  times: Times,
  startZone: string,
  untilMs: number,
  limit = VERIFY_LIMIT,
  windowMs = VERIFY_YEARS_MS
): { starts: number[]; complete: boolean } {
  const startMs = times.startsAt.getTime()
  const windowEnd = startMs + windowMs
  const start = times.start
  const { until: _until, count, ...withoutUntil } = recur

  // ical.js rolls a missing date (Feb 29 of a common year) over to the next
  // day, where RFC 5545 skips it. Those dates are dropped here, and COUNT is
  // applied after that, so it counts valid instances only.
  const freq = typeof recur.freq === "string" ? recur.freq.toUpperCase() : ""
  const byDate =
    freq === "YEARLY" ||
    (freq === "MONTHLY" && asList(recur.byday).length === 0)
  const maxCount = count === undefined ? Infinity : Number(count)
  const expected: number[] = []
  const iterator = toIcalRecur(
    byDate ? withoutUntil : { ...withoutUntil, count }
  ).iterator(
    ICAL.Time.fromData({
      year: start.year,
      month: start.month,
      day: start.day,
      hour: start.hour,
      minute: start.minute,
      second: start.second,
      isDate: start.date,
    })
  )
  let complete = false
  for (let index = 0; index < limit * 3; index++) {
    const time = iterator.next()
    if (!time) {
      complete = true
      break
    }
    if (
      byDate &&
      index > 0 &&
      (time.day !== start.day ||
        (freq === "YEARLY" && time.month !== start.month))
    ) {
      continue
    }
    if (expected.length >= maxCount) {
      complete = true
      break
    }
    const wall = utcMs(
      time.year,
      time.month,
      time.day,
      time.hour,
      time.minute,
      time.second
    )
    const instant =
      index === 0
        ? startMs
        : times.allDay || start.utc
          ? wall
          : wallClockToInstant(startZone, wall)
    if (instant >= windowEnd || (index > 0 && instant > untilMs)) {
      complete = true
      break
    }
    if (expected.length >= limit) break
    expected.push(instant)
  }
  return { starts: expected, complete }
}

/**
 * Compares the first occurrences of our engine against ical.js on the
 * original RRULE (exceptions ignored). Returns the first differing start, or
 * null when they agree.
 */
function firstDifference(
  input: SeriesInput,
  recur: Recur,
  times: Times,
  context: Context
): string | null {
  const startMs = input.start.getTime()
  const windowEnd = startMs + VERIFY_YEARS_MS
  let untilMs = Infinity
  if (recur.until !== undefined) {
    const instant = untilInstant(
      recur.until,
      times,
      zoneOfStart(times, context)
    )
    if (instant === null) return "unreadable UNTIL"
    untilMs = instant
  }
  const expected = referenceStarts(
    recur,
    times,
    zoneOfStart(times, context),
    untilMs
  )

  const actual = expandSeries(
    input,
    { from: input.start, to: new Date(windowEnd) },
    { limit: VERIFY_LIMIT }
  ).map((occurrence) => occurrence.start.getTime())

  const length = Math.max(expected.length, actual.length)
  for (let index = 0; index < length; index++) {
    if (expected[index] !== actual[index]) {
      const ms = expected[index] ?? actual[index] ?? startMs
      return times.allDay
        ? formatDateOnly(new Date(ms))
        : new Date(ms).toISOString()
    }
  }
  return null
}

type MappedSeries = {
  rule: RecurrenceRule
  timeZone: string | null
  input: SeriesInput
  exdates: number[]
  /** Zone floating times of this series are read in. */
  zone: string
}

function mapSeries(
  rec: Rec,
  times: Times,
  context: Context
): MappedSeries | Failure {
  const failure = (reason: ImportSkipReason, detail: string): Failure => ({
    ok: false,
    reason,
    detail,
    start: startLabel(times.allDay, times.startsAt.getTime()),
  })
  const rrules = rec.props.get("rrule") ?? []
  const first = rrules[0]
  const recur = first?.[3]
  if (!first || !isRecur(recur)) {
    return failure("unsupported_recurrence", "unreadable RRULE")
  }
  const text = recurText(recur)
  if (rrules.length > 1)
    return failure("unsupported_recurrence", `${text} (several RRULEs)`)
  if (rec.props.has("rdate") || rec.props.has("exrule")) {
    return failure("unsupported_recurrence", `${text} (RDATE/EXRULE)`)
  }

  const start = times.start
  let candidates: Array<string | null>
  if (times.allDay) {
    candidates = [null]
  } else if (start.tzid !== null && !start.utc) {
    if (!isValidTimeZone(start.tzid)) {
      return failure(
        "invalid_time",
        `TZID ${start.tzid} is not an IANA time zone`
      )
    }
    candidates = [start.tzid]
  } else if (start.utc) {
    // Weekdays and clock times of a UTC series are UTC ones: if the calendar
    // zone does not reproduce them (DST), fall back to UTC itself.
    candidates = [context.defaultZone, "UTC"]
  } else {
    candidates = [context.defaultZone]
  }

  let firstFailure: Failure | null = null
  for (const zone of candidates) {
    let failed: Failure
    try {
      const mapped = mapRule(recur, times, zone, zoneOfStart(times, context))
      if ("reason" in mapped) {
        failed = failure(mapped.reason, mapped.detail)
      } else {
        const input: SeriesInput = {
          rule: mapped.rule,
          start: times.startsAt,
          end: times.endsAt,
          allDay: times.allDay,
          timeZone: zone,
        }
        const difference = firstDifference(input, recur, times, context)
        if (difference === null) {
          return {
            rule: mapped.rule,
            timeZone: zone,
            input,
            exdates: [],
            zone: zone ?? context.defaultZone,
          }
        }
        failed = failure(
          "recurrence_mismatch",
          `${text} (differs at ${difference})`
        )
      }
    } catch {
      failed = failure("unsupported_recurrence", text)
    }
    firstFailure ??= failed
  }
  return firstFailure ?? failure("unsupported_recurrence", text)
}

/** Cancelled occurrences as instants, matched against the engine's own. */
function readExdates(rec: Rec, series: MappedSeries, context: Context) {
  const found = new Set<number>()
  for (const prop of rec.props.get("exdate") ?? []) {
    for (const value of prop.slice(3)) {
      const wall = parseWallString(value, prop[1].tzid)
      if (!wall) continue
      if (series.input.allDay) {
        found.add(utcMs(wall.year, wall.month, wall.day))
      } else if (wall.date) {
        // A whole day cancelled on a timed series: every occurrence on it.
        const midnight = utcMs(wall.year, wall.month, wall.day)
        const from = wallClockToInstant(series.zone, midnight)
        const to = wallClockToInstant(series.zone, midnight + DAY_MS)
        // Only those that START on it: one begun the evening before and
        // running past midnight stays.
        for (const occurrence of expandSeries(
          series.input,
          { from: new Date(from), to: new Date(to) },
          { limit: 20 }
        )) {
          const startMs = occurrence.start.getTime()
          if (startMs >= from && startMs < to) found.add(startMs)
        }
      } else {
        const instant = toInstant(wall, context, series.zone)
        if (instant !== null) found.add(instant)
      }
    }
  }
  return found
}

// ---------------------------------------------------------------------------
// Whole calendar
// ---------------------------------------------------------------------------

type State = {
  events: ImportEvent[]
  skipped: ImportSkipped[]
  cancelled: number
  adjustments: ImportAdjustments
}

function adjust(state: State, texts: Texts, extended: boolean) {
  const { adjustments } = state
  if (texts.titleTruncated) adjustments.titleTruncated++
  if (texts.descriptionTruncated) adjustments.descriptionTruncated++
  adjustments.linksDropped += texts.linksDropped
  if (extended) adjustments.durationExtended++
}

function skip(state: State, rec: Rec, failure: Failure) {
  state.skipped.push({
    title: textsOf(rec).title,
    start: failure.start,
    reason: failure.reason,
    ...(failure.detail === undefined ? {} : { detail: failure.detail }),
  })
}

function hashKey(rec: Rec) {
  const start = stringOf(rec.props.get("dtstart")?.[0]) ?? ""
  const summary = stringOf(rec.props.get("summary")?.[0]) ?? ""
  const recurrenceId = stringOf(rec.props.get("recurrence-id")?.[0]) ?? ""
  const end = stringOf(rec.props.get("dtend")?.[0]) ?? ""
  const duration = stringOf(rec.props.get("duration")?.[0]) ?? ""
  const description = stringOf(rec.props.get("description")?.[0]) ?? ""
  const hash = createHash("sha1")
    .update(
      JSON.stringify([start, summary, recurrenceId, end, duration, description])
    )
    .digest("hex")
    .slice(0, 20)
  return `nouid:${hash}`
}

/** Longer keys would overflow a btree index entry: replaced by a stable hash. */
const KEY_MAX = 200

function shortKey(key: string) {
  if (key.length <= KEY_MAX) return key
  return `uidhash:${createHash("sha256").update(key).digest("hex")}`
}

/** A key no other event of the file has: `base`, then `base#index`, then numbered. */
function uniqueKey(used: Set<string>, base: string, index: number) {
  let key = shortKey(base)
  for (let attempt = 0; used.has(key); attempt++) {
    key = shortKey(
      attempt === 0 ? `${base}#${index}` : `${base}#${index}#${attempt}`
    )
  }
  used.add(key)
  return key
}

function numberOf(prop: JProp | undefined) {
  const value = prop?.[3]
  return typeof value === "number" ? value : Number(value ?? 0) || 0
}

function modifiedOf(rec: Rec) {
  const wall = parseWall(rec.props.get("last-modified")?.[0])
  return wall ? wallMs(wall) : 0
}

/** Newest version of a repeated RECURRENCE-ID: highest SEQUENCE, then LAST-MODIFIED. */
function supersedes(candidate: Rec, current: Rec) {
  const bySequence =
    numberOf(candidate.props.get("sequence")?.[0]) -
    numberOf(current.props.get("sequence")?.[0])
  if (bySequence !== 0) return bySequence > 0
  return modifiedOf(candidate) > modifiedOf(current)
}

function singleEvent(key: string, texts: Texts, times: Times): ImportEvent {
  return {
    key,
    title: texts.title,
    description: texts.description,
    allDay: times.allDay,
    startsAt: times.startsAt,
    endsAt: times.endsAt,
    links: texts.links,
    recurrence: null,
    timeZone: null,
    exdates: [],
    overrides: [],
  }
}

function processCalendar(
  calendar: JComp,
  options: { fallbackTimeZone: string },
  state: State
): { name: string | null; timeZone: string | null } {
  const calendarProps = propsOf(calendar)
  const name = (textOf(calendarProps.get("x-wr-calname")?.[0]) ?? "").trim()
  const zoneName = (
    textOf(calendarProps.get("x-wr-timezone")?.[0]) ?? ""
  ).trim()
  const timeZone =
    zoneName !== "" && isValidTimeZone(zoneName) ? zoneName : null
  const defaultZone =
    timeZone ??
    (isValidTimeZone(options.fallbackTimeZone)
      ? options.fallbackTimeZone
      : "UTC")
  const context = createContext(calendar, defaultZone)

  const records: Rec[] = []
  for (const component of calendar[2]) {
    if (component[0].toLowerCase() !== "vevent") continue
    const props = propsOf(component)
    const rec: Rec = {
      index: records.length,
      props,
      uid: null,
      cancelled:
        (stringOf(props.get("status")?.[0]) ?? "").toUpperCase() ===
        "CANCELLED",
      isOverride: props.has("recurrence-id"),
    }
    const uid = (textOf(props.get("uid")?.[0]) ?? "").trim()
    rec.uid = uid === "" ? null : uid
    records.push(rec)
  }

  const heads = records.filter((rec) => !rec.isOverride)
  if (heads.length > MAXIMUM_IMPORT_EVENTS) throw new TooManyEvents()

  const overridesByUid = new Map<string, Rec[]>()
  const loose: Rec[] = []
  for (const rec of records) {
    if (!rec.isOverride) continue
    if (rec.uid === null) {
      loose.push(rec)
      continue
    }
    const group = overridesByUid.get(rec.uid)
    if (group) group.push(rec)
    else overridesByUid.set(rec.uid, [rec])
  }

  const standalones: Rec[] = [...loose]
  const consumed = new Set<string>()
  const seenUids = new Map<string, number>()
  const usedKeys = new Set<string>()

  for (const rec of heads) {
    try {
      const uid = rec.uid
      const repeated = uid !== null && seenUids.has(uid)
      if (uid !== null && !repeated) seenUids.set(uid, rec.index)
      const key = uniqueKey(usedKeys, uid ?? hashKey(rec), rec.index)

      if (rec.cancelled) {
        state.cancelled++
        continue
      }
      const times = resolveTimes(rec, context)
      if (!times.ok) {
        skip(state, rec, times)
        continue
      }
      const texts = textsOf(rec)

      if (!rec.props.has("rrule")) {
        if (rec.props.has("rdate")) {
          skip(state, rec, {
            ok: false,
            reason: "unsupported_recurrence",
            detail: "RDATE without RRULE",
            start: startLabel(times.allDay, times.startsAt.getTime()),
          })
          continue
        }
        adjust(state, texts, times.extended)
        state.events.push(singleEvent(key, texts, times))
        continue
      }

      const series = mapSeries(rec, times, context)
      if ("ok" in series) {
        skip(state, rec, series)
        continue
      }

      const event: ImportEvent = {
        ...singleEvent(key, texts, times),
        recurrence: series.rule,
        timeZone: series.timeZone,
      }
      const exdates = readExdates(rec, series, context)

      // Edited and cancelled occurrences (RECURRENCE-ID), newest version each.
      const group =
        uid !== null && !repeated ? (overridesByUid.get(uid) ?? []) : []
      const latest = new Map<number | string, { rec: Rec; ms: number | null }>()
      for (const override of group) {
        const wall = parseWall(override.props.get("recurrence-id")?.[0])
        const ms = wall
          ? series.input.allDay
            ? utcMs(wall.year, wall.month, wall.day)
            : toInstant(wall, context, series.zone)
          : null
        const id = ms ?? `index:${override.index}`
        const current = latest.get(id)
        if (!current || supersedes(override, current.rec)) {
          latest.set(id, { rec: override, ms })
        }
      }
      const edited: Array<{ rec: Rec; ms: number }> = []
      const elsewhere: Rec[] = []
      let cancelledElsewhere = 0
      for (const { rec: override, ms } of latest.values()) {
        const occurs = ms !== null && isOccurrence(series.input, new Date(ms))
        if (override.cancelled) {
          if (occurs) exdates.add(ms)
          else cancelledElsewhere++
        } else if (occurs) {
          edited.push({ rec: override, ms })
        } else {
          elsewhere.push(override)
        }
      }
      // An edited occurrence wins over a cancellation of the same one.
      for (const { ms } of edited) exdates.delete(ms)

      const real: number[] = []
      for (const ms of [...exdates].toSorted((a, b) => a - b)) {
        if (isOccurrence(series.input, new Date(ms))) real.push(ms)
      }
      if (real.length > MAXIMUM_EXDATES) {
        skip(state, rec, {
          ok: false,
          reason: "too_many_exdates",
          detail: `${real.length} cancelled occurrences`,
          start: startLabel(times.allDay, times.startsAt.getTime()),
        })
        // Its edited occurrences are left for the lone-instance pass.
        continue
      }
      if (uid !== null && !repeated) consumed.add(uid)
      state.cancelled += cancelledElsewhere
      standalones.push(...elsewhere)
      for (const { rec: override, ms } of edited) {
        const overrideTimes = resolveTimes(override, context)
        if (!overrideTimes.ok) {
          skip(state, override, overrideTimes)
          continue
        }
        const overrideTexts = textsOf(override)
        adjust(state, overrideTexts, overrideTimes.extended)
        const originalStart = new Date(ms)
        event.overrides.push({
          key: uniqueKey(
            usedKeys,
            `${uid}#${originalStart.toISOString()}`,
            override.index
          ),
          originalStart,
          title: overrideTexts.title,
          description: overrideTexts.description,
          allDay: overrideTimes.allDay,
          startsAt: overrideTimes.startsAt,
          endsAt: overrideTimes.endsAt,
          links: overrideTexts.links,
        })
      }
      event.exdates = real.map((ms) => new Date(ms))
      adjust(state, texts, times.extended)
      state.events.push(event)
    } catch {
      skip(state, rec, {
        ok: false,
        reason: "invalid_time",
        detail: "unreadable event",
        start: null,
      })
    }
  }

  // Overrides with no usable master: lone instances, or masters we skipped.
  for (const [uid, group] of overridesByUid) {
    if (!consumed.has(uid)) standalones.push(...group)
  }
  standalones.sort((a, b) => a.index - b.index)
  for (const rec of standalones) {
    try {
      const wall = parseWall(rec.props.get("recurrence-id")?.[0])
      const ms = wall
        ? wall.date
          ? utcMs(wall.year, wall.month, wall.day)
          : toInstant(wall, context)
        : null
      const base = rec.uid ?? hashKey(rec)
      const key = uniqueKey(
        usedKeys,
        ms === null
          ? `${base}#${rec.index}`
          : `${base}#${new Date(ms).toISOString()}`,
        rec.index
      )
      if (rec.cancelled) {
        state.cancelled++
        continue
      }
      const times = resolveTimes(rec, context)
      if (!times.ok) {
        skip(state, rec, times)
        continue
      }
      const texts = textsOf(rec)
      adjust(state, texts, times.extended)
      state.events.push(singleEvent(key, texts, times))
    } catch {
      skip(state, rec, {
        ok: false,
        reason: "invalid_time",
        detail: "unreadable event",
        start: null,
      })
    }
  }

  return { name: name === "" ? null : name, timeZone }
}

class TooManyEvents extends Error {}

export function parseIcs(
  text: string,
  options: { fallbackTimeZone: string }
): ParseIcsResult {
  try {
    const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
    if (
      !/^BEGIN:VCALENDAR/im.test(source) ||
      !/^END:VCALENDAR/im.test(source)
    ) {
      return { ok: false, reason: "INVALID_ICS" }
    }
    let calendars: JComp[] | null = null
    let unreadable: ImportSkipped[] = []
    try {
      calendars = parseJcal(source)
    } catch {
      const salvaged = salvage(source)
      calendars = salvaged?.calendars ?? null
      unreadable = salvaged?.unreadable ?? []
    }
    if (!calendars) return { ok: false, reason: "INVALID_ICS" }
    // ical.js tolerates a cut-off file: refuse it rather than lose events.
    const declared = (source.match(/^BEGIN:VEVENT/gim) ?? []).length
    const read =
      unreadable.length +
      calendars.reduce(
        (sum, calendar) =>
          sum +
          calendar[2].filter((part) => part[0].toLowerCase() === "vevent")
            .length,
        0
      )
    if (read < declared) return { ok: false, reason: "INVALID_ICS" }

    const state: State = {
      events: [],
      skipped: [...unreadable],
      cancelled: 0,
      adjustments: {
        titleTruncated: 0,
        descriptionTruncated: 0,
        linksDropped: 0,
        durationExtended: 0,
      },
    }
    let name: string | null = null
    let timeZone: string | null = null
    calendars.forEach((calendar, index) => {
      const info = processCalendar(calendar, options, state)
      if (index === 0) {
        name = info.name
        timeZone = info.timeZone
      }
    })
    if (state.events.length > MAXIMUM_IMPORT_EVENTS) {
      return { ok: false, reason: "TOO_MANY_EVENTS" }
    }
    const calendar: ParsedCalendar = {
      name,
      timeZone,
      events: state.events,
      skipped: state.skipped,
      cancelled: state.cancelled,
      adjustments: state.adjustments,
    }
    return { ok: true, calendar }
  } catch (error) {
    if (error instanceof TooManyEvents) {
      return { ok: false, reason: "TOO_MANY_EVENTS" }
    }
    return { ok: false, reason: "INVALID_ICS" }
  }
}
