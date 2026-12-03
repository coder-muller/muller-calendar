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

/** The shared calendar every space starts with. */
export const DEFAULT_CALENDAR_NAME = "Geral"
export const DEFAULT_CALENDAR_COLOR: CalendarColor = "blue"

export const CALENDAR_NAME_MIN = 1
export const CALENDAR_NAME_MAX = 60
/** Shared and private calendars together, per space. */
export const MAXIMUM_CALENDARS_PER_SPACE = 100

export const EVENT_TITLE_MAX = 200
export const EVENT_DESCRIPTION_MAX = 5000
/** The longest an event may last. */
export const MAXIMUM_EVENT_DAYS = 366
/** The widest window one events query may ask for (a 6-week month grid fits). */
export const MAXIMUM_EVENTS_RANGE_DAYS = 62
/** Video-call links and the like; each must be an http(s) URL. */
export const MAXIMUM_EVENT_LINKS = 5
export const EVENT_LINK_MAX = 2048
