import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { CalendarPage } from "@/components/calendar/calendar-page"
import { parseDateKey } from "@/lib/calendar/dates"

const viewSchema = z.enum(["day", "week", "month"])
const dateSchema = z.string().refine((value) => parseDateKey(value) !== null)

/**
 * Where the calendar is, kept in the URL so reload and back/forward keep the
 * place. Both are optional on purpose: `/calendar` is "this week, today", so the
 * links to it elsewhere in the app need no search, and the defaults are
 * resolved by `useCalendarNav`.
 */
type CalendarSearch = {
  view?: z.infer<typeof viewSchema>
  /** `YYYY-MM-DD`: any day of the period on screen. */
  date?: string
}

export const Route = createFileRoute("/_authed/_shell/calendar")({
  // Anything invalid (a typo, an old link, "2026-02-31") is dropped silently
  // and the default takes its place; the page never shows an error for it.
  validateSearch: (search: Record<string, unknown>): CalendarSearch => {
    const view = viewSchema.safeParse(search.view)
    const date = dateSchema.safeParse(search.date)
    return {
      ...(view.success ? { view: view.data } : {}),
      ...(date.success ? { date: date.data } : {}),
    }
  },
  component: CalendarPage,
})
