import { useEffect, useMemo, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"

import type { CalendarEvent } from "@/lib/calendar/types"
import { fetchExportEvents } from "@/lib/export/collect"
import { countExportEvents } from "@/lib/export/model"
import type { ExportPeriod } from "@/lib/export/options"
import { checkPeriod, periodBounds } from "@/lib/export/period"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

/** Typed dates settle this long before they are fetched. */
const TYPING_DEBOUNCE_MS = 250
// Fresh on every opening: an event edited since the last one must be in the file.
const STALE_MS = 0

type Days = { from: string; to: string }

/** Follows `value` after a pause; `immediate` skips the wait. */
function useSettled(value: Days, immediate: boolean): Days {
  const [settled, setSettled] = useState(value)

  useEffect(() => {
    const timer = immediate
      ? undefined
      : window.setTimeout(() => setSettled(value), TYPING_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [value, immediate])

  return immediate ? value : settled
}

/**
 * The events of the chosen period, fetched while the panel is open, and how
 * many of them the chosen calendars leave. `events` is empty while they do
 * not describe the current period; `count` keeps the previous number until
 * the new one is in (`ready` says it is final).
 */
export function useExportData({
  open,
  period,
  calendarIds,
  holidayCalendarIds,
}: {
  open: boolean
  period: ExportPeriod
  calendarIds: readonly string[]
  /** Calendars of kind "holidays": generated, never counted as capped. */
  holidayCalendarIds?: ReadonlySet<string>
}) {
  const spaceId = useActiveSpaceId()
  const valid = checkPeriod(period.from, period.to) === "ok"

  const days = useMemo(
    () => ({ from: period.from, to: period.to }),
    [period.from, period.to]
  )
  // Presets change in one step; only typed days need to settle.
  const settled = useSettled(days, period.preset !== "custom")
  const synced = settled.from === days.from && settled.to === days.to
  const fetchable =
    valid && synced && checkPeriod(settled.from, settled.to) === "ok"

  const query = useQuery({
    queryKey: queryKeys.exportEvents(spaceId, settled.from, settled.to),
    queryFn: ({ signal }) => {
      if (spaceId === null) throw new Error("No active space")
      const { start, end } = periodBounds({ preset: "custom", ...settled })
      return fetchExportEvents({
        spaceId,
        start,
        end,
        signal,
        holidayCalendarIds,
      })
    },
    enabled: open && spaceId !== null && fetchable,
    staleTime: STALE_MS,
    retry: 1,
    placeholderData: keepPreviousData,
  })

  const current = fetchable && !query.isPlaceholderData ? query.data : undefined
  const events: CalendarEvent[] = useMemo(
    () => current?.events ?? [],
    [current]
  )

  const fresh = useMemo(
    () =>
      current
        ? countExportEvents(current.events, {
            period,
            calendarIds: [...calendarIds],
          })
        : null,
    [current, period, calendarIds]
  )

  // The last known count stays while the next one loads, so the label does
  // not flash between numbers and a bare "Exportar".
  const [shown, setShown] = useState<number | null>(null)
  if (fresh !== null && fresh !== shown) setShown(fresh)

  // A cached result is on screen while it is refetched: it may be stale, so
  // only a settled fetch is good enough to build a file from.
  const ready = current !== undefined && !query.isFetching

  return {
    events,
    count: valid ? shown : null,
    truncated: current?.truncated ?? false,
    error: fetchable && query.isError,
    ready,
    refetch: () => void query.refetch(),
  }
}
