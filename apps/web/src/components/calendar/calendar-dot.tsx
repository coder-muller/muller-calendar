import type { CalendarColor } from "api/calendar-shared"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"

/** A calendar's colour as a small dot. */
export function CalendarDot({
  color,
  className,
}: {
  color: CalendarColor
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2.5 shrink-0 rounded-full",
        calendarColorStyle(color).dot,
        className
      )}
    />
  )
}
