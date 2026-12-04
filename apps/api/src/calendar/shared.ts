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
 * What a restricted role can do in a shared calendar it reaches: "write" sees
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
