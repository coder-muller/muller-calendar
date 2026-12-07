/**
 * Shared by the API and the web (`api/calendar-shared`): the server enforces
 * these limits and the client mirrors them, so this file must never import
 * anything server-only.
 */

/** Pastels of one lightness and chroma (`--event-*` in globals.css). */
export const CALENDAR_COLORS = [
  "blue",
  "teal",
  "green",
  "amber",
  "orange",
  "rose",
  "lilac",
  "stone",
] as const

export type CalendarColor = (typeof CALENDAR_COLORS)[number]

export function isCalendarColor(value: string): value is CalendarColor {
  return CALENDAR_COLORS.some((color) => color === value)
}

/**
 * Who sees a calendar and its events: everyone in the space, or only the
 * person who created it ("Só eu"). Events inherit it; it never changes after
 * creation, so an event can never leak by moving its calendar's setting.
 */
export const CALENDAR_VISIBILITIES = ["space", "private"] as const

export type CalendarVisibility = (typeof CALENDAR_VISIBILITIES)[number]

export function isCalendarVisibility(
  value: string
): value is CalendarVisibility {
  return CALENDAR_VISIBILITIES.some((visibility) => visibility === value)
}

/**
 * "standard" calendars hold stored events; a "holidays" calendar (at most one
 * per space, always shared) generates its events on read and is managed only
 * from the space settings.
 */
export const CALENDAR_KINDS = ["standard", "holidays"] as const

export type CalendarKind = (typeof CALENDAR_KINDS)[number]

export function isCalendarKind(value: string): value is CalendarKind {
  return CALENDAR_KINDS.some((kind) => kind === value)
}

/**
 * What a restricted member can do in a shared calendar it reaches: "write" sees
 * and creates events, "read" only sees. A calendar with no grant is hidden.
 */
export const CALENDAR_ACCESS_LEVELS = ["write", "read"] as const

export type CalendarAccessLevel = (typeof CALENDAR_ACCESS_LEVELS)[number]

export function isCalendarAccessLevel(
  value: string
): value is CalendarAccessLevel {
  return CALENDAR_ACCESS_LEVELS.some((level) => level === value)
}

/** The shared calendar every space starts with. */
export const DEFAULT_CALENDAR_NAME = "Geral"
export const DEFAULT_CALENDAR_COLOR: CalendarColor = "blue"

export const CALENDAR_NAME_MIN = 1
export const CALENDAR_NAME_MAX = 60
/**
 * Shared calendars per space. Private ones do not count here (nobody could
 * tell why a 409 came back, and one member could exhaust everyone's slots);
 * they have their own per-owner cap.
 */
export const MAXIMUM_CALENDARS_PER_SPACE = 100
/** Private calendars one person may own in one space. */
export const MAXIMUM_PRIVATE_CALENDARS_PER_USER = 20

export const EVENT_TITLE_MAX = 200
export const EVENT_DESCRIPTION_MAX = 5000
/** The longest an event may last. */
export const MAXIMUM_EVENT_DAYS = 366
/** The widest window one events query may ask for (a 6-week month grid fits). */
export const MAXIMUM_EVENTS_RANGE_DAYS = 62
/**
 * Hard ceiling on the rows one events query returns (ordered by start, so the
 * earliest ones win). A 62-day window of a busy space stays far below it;
 * there is no pagination yet, so a window that hits it is silently cut.
 */
export const MAXIMUM_EVENTS_PER_QUERY = 2000
/** Video-call links and the like; each must be an http(s) URL. */
export const MAXIMUM_EVENT_LINKS = 5
export const EVENT_LINK_MAX = 2048

/** What an entry of an event's history records. */
export const EVENT_ACTIVITY_ACTIONS = [
  "created",
  "updated",
  "deleted",
  "restored",
] as const

export type EventActivityAction = (typeof EVENT_ACTIVITY_ACTIONS)[number]
/** How long a deleted event can be brought back (and its history kept). */
export const EVENT_RESTORE_WINDOW_MS = 24 * 60 * 60 * 1000

/** Global event search: the longest query, after trimming. */
export const SEARCH_QUERY_MAX = 100
/** Results per request: the default, and the most a client may ask for. */
export const SEARCH_DEFAULT_LIMIT = 50
export const SEARCH_MAX_LIMIT = 200
/** Words of a query that count (each must match, so more only slows it). */
export const SEARCH_TERMS_MAX = 8

/**
 * Accent folding without the `unaccent` extension: the SQL side is
 * `translate(lower(x), FOLD_FROM, FOLD_TO)` and `foldForSearch` applies the
 * same table, so a term folded in JS matches text folded by Postgres.
 * Lowercase only: both sides lowercase first. Shared with the web app, which
 * marks the matched words with the same rule. `ß` is left alone.
 */
export const FOLD_FROM =
  "àáâãäåāăąçćčďèéêëēėęěìíîïīįľłñńňòóôõöøōőŕřśšşťùúûüūůűýÿžźż"
export const FOLD_TO =
  "aaaaaaaaacccdeeeeeeeeiiiiiillnnnoooooooorrssstuuuuuuuyyzzz"

const FOLD_MAP = new Map(
  Array.from(FOLD_FROM).map((char, index) => [char, Array.from(FOLD_TO)[index]])
)

/** What a query term or a text is compared as: lowercase, no Latin accents. */
export function foldForSearch(text: string) {
  return Array.from(
    text.toLowerCase(),
    (char) => FOLD_MAP.get(char) ?? char
  ).join("")
}

/** Folded, unique words of a query, at most `SEARCH_TERMS_MAX`. */
export function searchTerms(query: string) {
  const terms = new Set<string>()
  for (const word of query.trim().split(/\s+/)) {
    if (word) terms.add(foldForSearch(word))
    if (terms.size >= SEARCH_TERMS_MAX) break
  }
  return [...terms]
}

/** Matching series expanded per search; the most recently started win. */
export const SEARCH_MAX_SERIES = 200
/** How far from now a series' occurrences are searched, both ways. */
export const SEARCH_SERIES_HORIZON_DAYS = 730

/** Millisecond lengths shared by the server's calendar code. */
export const MINUTE_MS = 60 * 1000
export const HOUR_MS = 60 * MINUTE_MS
export const DAY_MS = 24 * HOUR_MS

/** The part of a recurrence rule that decides how often it repeats. */
type RepeatShape = {
  freq: "daily" | "weekly" | "monthly" | "yearly"
  interval: number
  byWeekday?: readonly number[]
}

/**
 * The fewest days between two occurrences of a rule, whatever the start:
 * months count as 28 days and years as 365. A weekly rule on several weekdays
 * is as frequent as its closest pair (wrapping into the next period). The
 * first occurrence is always kept even off the chosen weekdays, so its gap to
 * the next one is not considered.
 */
export function minimumRepeatDays(rule: RepeatShape) {
  if (rule.freq === "daily") return rule.interval
  if (rule.freq === "monthly") return 28 * rule.interval
  if (rule.freq === "yearly") return 365 * rule.interval
  const days = [...new Set(rule.byWeekday ?? [])].toSorted((a, b) => a - b)
  const first = days[0]
  const last = days.at(-1)
  if (first === undefined || last === undefined) return 7 * rule.interval
  let smallest = 7 * rule.interval - (last - first)
  for (let index = 1; index < days.length; index++) {
    const gap = (days[index] ?? 0) - (days[index - 1] ?? 0)
    if (gap < smallest) smallest = gap
  }
  return smallest
}

/**
 * Whether one occurrence lasts longer than the gap to the next (Google
 * Calendar's "duration must be shorter than how frequently it occurs"). Such
 * a series would stack occurrences on top of each other, and with a duration
 * of up to a year it would expand into hundreds of thousands of them.
 */
export function outlastsRepeat(rule: RepeatShape, durationMs: number) {
  return durationMs > minimumRepeatDays(rule) * DAY_MS
}

/** 0001-01-01T00:00:00Z: the earliest instant an event or query may use. */
export const MIN_INSTANT_MS = -62_135_596_800_000
/** 9999-12-31T23:59:59.999Z: the latest start. */
export const MAX_INSTANT_MS = 253_402_300_799_999
/**
 * 10000-01-01T00:00:00Z: ends are exclusive, so an event (or an all-day event
 * on 9999-12-31) may end exactly here.
 */
export const MAX_END_MS = MAX_INSTANT_MS + 1

export function clampInstant(ms: number) {
  return Math.min(Math.max(ms, MIN_INSTANT_MS), MAX_END_MS)
}
