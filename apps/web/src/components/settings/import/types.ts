import type { ImportReport } from "api/calendar-import"
import type { CalendarColor, CalendarVisibility } from "api/calendar-shared"

/** Where one Google calendar goes. */
export type Destination =
  | { kind: "skip" }
  | { kind: "new"; visibility: CalendarVisibility }
  | { kind: "existing"; calendarId: string }

/** One dry run: the file measured against one destination. */
export type Check =
  | { state: "pending" }
  | { state: "ready"; report: ImportReport }
  | { state: "failed"; message: string }

/** The commit of one row. */
export type Run =
  | { state: "idle" }
  | { state: "queued" }
  | { state: "importing" }
  | { state: "done"; report: ImportReport }
  | {
      state: "failed"
      message: string
      /** False when trying again cannot help (a limit, no permission): pick another destination. */
      retryable: boolean
    }

/** One Google calendar (one .ics) on its way in. */
export type ImportRow = {
  id: string
  /** Name of the file without its extension, for when the file names no calendar. */
  fallbackName: string
  /** The text of the .ics; null when the file could not even be read. */
  ics: string | null
  /** The colour a new calendar would get. */
  color: CalendarColor
  /** The name a new calendar would get; editable. */
  newName: string
  destination: Destination
  /** Dry runs by destination (see `checkKey`). */
  checks: Record<string, Check>
  run: Run
  /** One quiet line about what happened to this row (e.g. it reused a calendar). */
  notice: string | null
}

export type ImportStage =
  | "empty"
  | "reading"
  | "review"
  | "importing"
  | "done"
  | "error"

export type Failure = {
  title: string
  body: string
  /** The same files can be read again (the server could not be reached). */
  retryable?: boolean
}
