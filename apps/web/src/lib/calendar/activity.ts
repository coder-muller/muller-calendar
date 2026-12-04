import type { RecurrenceRule } from "api/calendar-recurrence"
import type { CalendarColor } from "api/calendar-shared"

import type { SeriesScope, WireTimes } from "@/lib/calendar/types"

/**
 * An event's history as `GET /api/spaces/events/:id/activity` sends it, newest
 * first. The shape is written down here, once, for the screens and the copy
 * module. The route types `color` as a plain string, so the response is read
 * through `parseActivity`, which is where the wire meets these types.
 */

type ActivityAction = "created" | "updated" | "deleted" | "restored"

/** `null` actor: the person is gone from the space. */
export type ActivityActor = {
  id: string
  name: string
  image: string | null
}

/** A calendar as a change names it; `null` where it is gone or not visible. */
export type ActivityCalendar = {
  id: string
  name: string
  color: CalendarColor
}

export type ActivityChange =
  | { field: "title"; from: string; to: string }
  /** The text itself is never sent: only that it changed. */
  | { field: "description" }
  | {
      field: "calendar"
      from: ActivityCalendar | null
      to: ActivityCalendar | null
    }
  | { field: "time"; from: WireTimes; to: WireTimes }
  | {
      field: "recurrence"
      from: RecurrenceRule | null
      to: RecurrenceRule | null
      /**
       * The event's start on each side, which a rule is described from
       * ("todo dia 5", "toda 2ª segunda"): "YYYY-MM-DD" when all-day, else an
       * ISO instant.
       */
      fromAnchor: string
      toAnchor: string
    }
  | { field: "links"; added: string[]; removed: string[] }

export type ActivityEntry = {
  id: string
  action: ActivityAction
  /** ISO instant. */
  at: string
  actor: ActivityActor | null
  /** `null` for a single event: there is no series to scope. */
  scope: SeriesScope | null
  /** The occurrence it targeted: "YYYY-MM-DD" when all-day, else an ISO instant. */
  occurrence: { start: string; allDay: boolean } | null
  changes: ActivityChange[]
}

/** The parts every entry must have for a screen to draw it. */
function isEntry(value: unknown): value is ActivityEntry {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "at" in value &&
    typeof value.at === "string" &&
    "action" in value &&
    typeof value.action === "string" &&
    "changes" in value &&
    Array.isArray(value.changes)
  )
}

/**
 * The response body as entries. The server writes what these types say (its
 * colours are the calendar palette), the route just does not narrow them; an
 * entry that is not even shaped like one is dropped rather than drawn.
 */
export function parseActivity(body: {
  activity: readonly unknown[]
}): ActivityEntry[] {
  return body.activity.filter(isEntry)
}
