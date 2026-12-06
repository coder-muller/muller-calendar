import { Hono } from "hono"
import { z } from "zod"

import { actorOf, recordAudit } from "../../audit/record"
import { getDb } from "../../db"
import { ApiError } from "../../http/errors"
import { jsonBody } from "../../http/validate"
import { publishFromRequest } from "../../realtime/publish"
import type { SpaceEnv } from "../../spaces/context"
import { canCreateCalendar, canCreateEventIn } from "../access"
import { createCalendarWithCaps } from "../calendars-routes"
import { audienceOf, findVisibleCalendar, loadViewer } from "../queries"
import { isValidTimeZone } from "../recurrence"
import {
  CALENDAR_COLORS,
  CALENDAR_NAME_MAX,
  CALENDAR_NAME_MIN,
  CALENDAR_VISIBILITIES,
} from "../shared"
import { parseIcs } from "./ical"
import {
  buildReport,
  fileKeys,
  findExistingCalendars,
  findImportedKeys,
  insertImportedEvents,
  planImport,
  prepareEvents,
} from "./insert"
import { MAXIMUM_IMPORT_ICS_CHARS } from "./types"

const destination = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("new"),
    name: z.string().trim().min(CALENDAR_NAME_MIN).max(CALENDAR_NAME_MAX),
    color: z.enum(CALENDAR_COLORS),
    visibility: z.enum(CALENDAR_VISIBILITIES),
  }),
  z.object({
    kind: z.literal("existing"),
    calendarId: z.string().min(1).max(200),
  }),
])

export const importBody = z
  .object({
    ics: z.string().max(MAXIMUM_IMPORT_ICS_CHARS),
    fallbackTimeZone: z.string().refine(isValidTimeZone, "Unknown time zone"),
    dryRun: z.boolean(),
    destination: destination.optional(),
  })
  .refine((value) => value.dryRun || value.destination !== undefined, {
    message: "A destination is required",
    path: ["destination"],
  })

/** Seeing a calendar is not enough: it must take events from this person. */
async function findWritableCalendar(
  organizationId: string,
  calendarId: string,
  viewer: Awaited<ReturnType<typeof loadViewer>>
) {
  const calendar = await findVisibleCalendar(
    getDb(),
    organizationId,
    calendarId,
    viewer
  )
  if (calendar.kind === "holidays") {
    throw new ApiError(
      400,
      "CALENDAR_READ_ONLY",
      "This calendar cannot hold events"
    )
  }
  if (!canCreateEventIn(calendar, viewer)) {
    throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
  }
  return calendar
}

export const importRoutes = new Hono<SpaceEnv>().post(
  "/ics",
  jsonBody(importBody),
  async (c) => {
    const { organizationId } = c.var.space
    const viewer = await loadViewer(c)
    const body = c.req.valid("json")
    const dest = body.destination
    const db = getDb()

    // Permissions before the (CPU heavy) parse; a dry run only needs to see
    // the destination it measures against.
    let target: Awaited<ReturnType<typeof findWritableCalendar>> | null = null
    if (dest?.kind === "existing") {
      target = await findWritableCalendar(
        organizationId,
        dest.calendarId,
        viewer
      )
    } else if (
      dest?.kind === "new" &&
      !body.dryRun &&
      !canCreateCalendar(dest.visibility, viewer)
    ) {
      throw new ApiError(403, "FORBIDDEN", "You are not allowed to do this")
    }

    const result = parseIcs(body.ics, {
      fallbackTimeZone: body.fallbackTimeZone,
    })
    if (!result.ok) {
      throw new ApiError(
        400,
        result.reason,
        result.reason === "TOO_MANY_EVENTS"
          ? "The file has too many events"
          : "This is not a readable calendar file"
      )
    }
    const parsed = result.calendar
    const keys = fileKeys(parsed)
    const existingCalendars = await findExistingCalendars(
      db,
      organizationId,
      viewer,
      keys
    )

    if (body.dryRun) {
      const present = target
        ? await findImportedKeys(db, target.id, keys)
        : new Set<string>()
      const plan = planImport(parsed, present)
      const { ready, rejected } = prepareEvents(plan.fresh)
      return c.json(
        buildReport({
          parsed,
          created: ready.length,
          alreadyImported: plan.alreadyImported,
          extraSkipped: rejected,
          fallbackTimeZone: body.fallbackTimeZone,
          existingCalendars,
          calendarId: null,
        })
      )
    }

    const outcome = await db.transaction(async (tx) => {
      let calendar = target
      if (dest?.kind === "new") {
        calendar = (
          await createCalendarWithCaps(tx, c, {
            organizationId,
            viewer,
            body: dest,
          })
        ).row
      }
      if (!calendar) throw new Error("No destination")

      const present = await findImportedKeys(tx, calendar.id, keys)
      const plan = planImport(parsed, present)
      const { ready, rejected } = prepareEvents(plan.fresh)
      const { created } = await insertImportedEvents(tx, {
        organizationId,
        calendarId: calendar.id,
        actorId: viewer.userId,
        events: ready,
      })
      // Rows that lost a race on the unique index are already imported.
      const alreadyImported = plan.alreadyImported + (ready.length - created)

      await recordAudit(tx, {
        organizationId,
        actor: actorOf(c),
        action: "event.import",
        target: { id: calendar.id, label: calendar.name },
        calendars: [calendar],
        details: {
          calendar: {
            id: calendar.id,
            name: calendar.name,
            color: calendar.color,
          },
          count: created,
          imported: {
            created,
            alreadyImported,
            skipped: parsed.skipped.length + rejected.length,
            fileCalendarName: parsed.name,
          },
        },
      })
      return { calendar, created, alreadyImported, rejected }
    })

    void publishFromRequest(
      c,
      organizationId,
      ["calendars", "events"],
      audienceOf(outcome.calendar)
    )

    return c.json(
      buildReport({
        parsed,
        created: outcome.created,
        alreadyImported: outcome.alreadyImported,
        extraSkipped: outcome.rejected,
        fallbackTimeZone: body.fallbackTimeZone,
        existingCalendars,
        calendarId: outcome.calendar.id,
      })
    )
  }
)
