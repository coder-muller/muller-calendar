import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { CalendarPage } from "@/components/calendar/calendar-page"
import {
  MAX_RANGE_DAYS,
  MAX_RANGE_WEEKS,
  parseDateKey,
} from "@/lib/calendar/dates"

const viewSchema = z.enum(["day", "week", "month", "days", "weeks"])
// TanStack may hand the value over as a number or as a numeric string.
const countSchema = z.coerce.number().int()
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
  /** Only with `view` "days" (2..7) or "weeks" (2..6): the length of the period. */
  count?: number
}

export const Route = createFileRoute("/_authed/_shell/calendar")({
  // Anything invalid (a typo, an old link, "2026-02-31") is dropped silently
  // and the default takes its place; the page never shows an error for it.
  validateSearch: (search: Record<string, unknown>): CalendarSearch => {
    const view = viewSchema.safeParse(search.view)
    const date = dateSchema.safeParse(search.date)

    // A custom period is meaningless without its length: with no valid
    // `count` both are dropped and the default view takes over. The count of
    // any other view is dropped on its own.
    let range: Pick<CalendarSearch, "view" | "count"> = {}
    if (view.success) {
      if (view.data === "days" || view.data === "weeks") {
        const max = view.data === "days" ? MAX_RANGE_DAYS : MAX_RANGE_WEEKS
        const raw = search.count
        const count =
          typeof raw === "number" ||
          (typeof raw === "string" && raw.trim() !== "")
            ? countSchema.safeParse(raw)
            : null
        if (count?.success && count.data >= 2 && count.data <= max) {
          range = { view: view.data, count: count.data }
        }
      } else {
        range = { view: view.data }
      }
    }

    return {
      ...range,
      ...(date.success ? { date: date.data } : {}),
    }
  },
  component: CalendarPage,
})
