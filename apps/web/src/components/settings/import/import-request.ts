import type { ImportReport } from "api/calendar-import"
import type { CalendarColor, CalendarVisibility } from "api/calendar-shared"

import { api, unwrap } from "@/lib/api"
import { spaceRequest } from "@/lib/calendar/queries"

export type ImportDestinationBody =
  | {
      kind: "new"
      name: string
      color: CalendarColor
      visibility: CalendarVisibility
    }
  | { kind: "existing"; calendarId: string }

/** One .ics against the server: a dry run measures, a commit writes. */
export async function requestImport(input: {
  spaceId: string | null
  ics: string
  dryRun: boolean
  destination?: ImportDestinationBody
}): Promise<ImportReport> {
  const { spaceId, ics, dryRun, destination } = input
  return unwrap(
    api.api.spaces.imports.ics.$post(
      {
        json: {
          ics,
          dryRun,
          fallbackTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          ...(destination ? { destination } : {}),
        },
      },
      spaceRequest(spaceId)
    )
  )
}

/** At most `max` calls run at once; the rest wait their turn. */
export function createLimiter(max: number) {
  let active = 0
  const waiting: Array<() => void> = []

  return async function limit<T>(task: () => Promise<T>): Promise<T> {
    if (active >= max) {
      // The slot is handed over by whoever finishes, so `active` never dips.
      await new Promise<void>((resolve) => waiting.push(resolve))
    } else {
      active += 1
    }
    try {
      return await task()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else active -= 1
    }
  }
}
