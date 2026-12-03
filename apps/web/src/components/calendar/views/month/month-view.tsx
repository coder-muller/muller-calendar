import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { useMemo } from "react"

import type { VisibleEvent } from "@/lib/calendar/types"

import { MonthDnd } from "./month-drag"
import { toMonthItem } from "./month-items"
import { MonthDesktop } from "./month-desktop"
import { MonthMobile } from "./month-mobile"

/**
 * The month: a full grid with event cards on desktop, Apple-style dots and an
 * agenda below on phones. `days` are the 42 visible days; `loading` draws the
 * same grid with skeleton bars, so the first load shifts nothing.
 */
export function MonthView({
  days,
  anchor,
  events,
  loading,
  onOpenDay,
}: {
  days: Date[]
  anchor: Date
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
            items={shifted}
            loading={loading}
            onOpenDay={onOpenDay}
          />
        ) : (
          <MonthDesktop
            days={days}
            anchor={anchor}
            items={shifted}
            loading={loading}
            onOpenDay={onOpenDay}
          />
        )
      }
    </MonthDnd>
  )
}
