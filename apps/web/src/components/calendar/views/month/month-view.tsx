import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { useMemo } from "react"

import type { VisibleEvent } from "@/lib/calendar/types"

import { MonthDnd } from "./month-drag"
import { toMonthItem } from "./month-items"
import { MonthDesktop } from "./month-desktop"
import { MonthMobile } from "./month-mobile"

/**
 * The month: a full grid with event cards on desktop, Apple-style dots and an
 * agenda below on phones. `days` are the visible days, whole Sunday weeks (42 for a month, 14 to 42
 * for a custom run of weeks); `loading` draws the
 * same grid with skeleton bars, so the first load shifts nothing.
 */
export function MonthView({
  days,
  anchor,
  dimOutsideMonth = true,
  events,
  loading,
  onOpenDay,
}: {
  days: Date[]
  anchor: Date
  /** A month dims the days of its neighbours; a custom run of weeks has no month. */
  dimOutsideMonth?: boolean
  events: VisibleEvent[]
  loading: boolean
  onOpenDay: (day: Date) => void
}) {
  const isMobile = useIsMobile()
  const items = useMemo(() => events.map(toMonthItem), [events])

  return (
    <MonthDnd items={items}>
      {(shifted) =>
        isMobile ? (
          <MonthMobile
            days={days}
            anchor={anchor}
            dimOutsideMonth={dimOutsideMonth}
            items={shifted}
            loading={loading}
            onOpenDay={onOpenDay}
          />
        ) : (
          <MonthDesktop
            days={days}
            anchor={anchor}
            dimOutsideMonth={dimOutsideMonth}
            items={shifted}
            loading={loading}
            onOpenDay={onOpenDay}
          />
        )
      }
    </MonthDnd>
  )
}
