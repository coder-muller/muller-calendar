import { EVENT_DESCRIPTION_MAX, EVENT_TITLE_MAX } from "./shared"

/**
 * Shared by the API and the web (`api/templates-shared`): the server enforces
 * these limits and the client mirrors them, so this file must never import
 * anything server-only.
 */

export const TEMPLATE_NAME_MIN = 1
export const TEMPLATE_NAME_MAX = 80
/** A template's title and description hold what an event's do, markers included. */
export const TEMPLATE_TITLE_MAX = EVENT_TITLE_MAX
export const TEMPLATE_DESCRIPTION_MAX = EVENT_DESCRIPTION_MAX
/** Templates per space. */
export const MAXIMUM_TEMPLATES = 200

/**
 * Whether a calendar may be a template's default: a shared regular calendar.
 * A private one would show its name to the whole space through the template,
 * and the holidays calendar holds no stored events.
 */
export function canBeTemplateCalendar(calendar: {
  visibility: string
  kind: string
}): boolean {
  return calendar.visibility === "space" && calendar.kind === "standard"
}
