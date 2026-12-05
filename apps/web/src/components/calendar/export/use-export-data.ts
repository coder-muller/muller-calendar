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
 * many of them the chosen calendars leave. The count is `null` (and `events`
 * empty) while it does not describe the current period: a pause after typing,
 * or the window still loading.
 */
export function useExportData({
  open,
  period,
  calendarIds,
}: {
  open: boolean
  period: ExportPeriod
  calendarIds: readonly string[]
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
      })
    },
    enabled: open && spaceId !== null && fetchable,
    staleTime: STALE_MS,
    placeholderData: keepPreviousData,
  })

  const current = fetchable && !query.isPlaceholderData ? query.data : undefined
  const events: CalendarEvent[] = useMemo(
    () => current?.events ?? [],
    [current]
  )

  const count = useMemo(
    () =>
      current
        ? countExportEvents(current.events, {
            period,
            calendarIds: [...calendarIds],
          })
        : null,
    [current, period, calendarIds]
  )

  return {
    events,
    count,
    truncated: current?.truncated ?? false,
    /** Something is on its way: a settling pause or a request. */
    loading: valid && count === null && !query.isError,
    error: fetchable && query.isError,
    ready: current !== undefined,
    refetch: () => void query.refetch(),
  }
}
