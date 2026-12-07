import type { ImportReport } from "api/calendar-import"
import type { CalendarColor, CalendarVisibility } from "api/calendar-shared"

import { api, ApiError, unwrap } from "@/lib/api"
import { spaceRequest } from "@/lib/calendar/queries"

export type ImportDestinationBody =
  | {
      kind: "new"
      name: string
      color: CalendarColor
      visibility: CalendarVisibility
    }
  | { kind: "existing"; calendarId: string }

/** A dry run only reads and measures; a commit writes a whole file. */
const DRY_RUN_TIMEOUT_MS = 90_000
const COMMIT_TIMEOUT_MS = 180_000

const timedOut = () =>
  new ApiError("TIMEOUT", "O servidor demorou demais para responder.", 0)

/**
 * One .ics against the server: a dry run measures, a commit writes.
 * `signal` cancels it (the person left or started over); a request that
 * already reached the server may still finish there, which is fine because
 * imports are idempotent. A request that takes too long fails with a
 * retryable `TIMEOUT`.
 */
export async function requestImport(input: {
  spaceId: string | null
  ics: string
  dryRun: boolean
  destination?: ImportDestinationBody
  signal?: AbortSignal
  timeoutMs?: number
}): Promise<ImportReport> {
  const { spaceId, ics, dryRun, destination, signal } = input
  signal?.throwIfAborted()
  const timeout = AbortSignal.timeout(
    input.timeoutMs ?? (dryRun ? DRY_RUN_TIMEOUT_MS : COMMIT_TIMEOUT_MS)
  )
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout

  let report: ImportReport | undefined
  try {
    report = await unwrap(
      api.api.spaces.imports.ics.$post(
        {
          json: {
            ics,
            dryRun,
            fallbackTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            ...(destination ? { destination } : {}),
          },
        },
        spaceRequest(spaceId, combined)
      )
    )
  } catch (error) {
    // The caller dropped the request: it ignores whatever this throws.
    if (signal?.aborted) throw error
    if (timeout.aborted) throw timedOut()
    throw error
  }
  // The answer started and was cut by the clock while its body was read.
  if (report === undefined) {
    signal?.throwIfAborted()
    throw timeout.aborted ? timedOut() : new ApiError("NETWORK", "", 0)
  }
  return report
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
