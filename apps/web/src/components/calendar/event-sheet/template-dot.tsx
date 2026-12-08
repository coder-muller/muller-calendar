import { cn } from "@workspace/ui/lib/utils"

import { CalendarDot } from "@/components/calendar/calendar-dot"
import type { Calendar } from "@/lib/calendar/types"

/**
 * The dot before a template's name. A template without a calendar keeps the
 * column with a hollow ring, so every name starts at the same x.
 */
export function TemplateDot({
  calendar,
  className,
}: {
  calendar: Calendar | undefined
  className?: string
}) {
  if (calendar)
    return <CalendarDot color={calendar.color} className={className} />
  return (
    <span
      aria-hidden
      className={cn(
        "size-2.5 shrink-0 rounded-full border-[1.5px] border-muted-foreground/50",
        className
      )}
    />
  )
}
