import { useState } from "react"

import { Button } from "@workspace/ui/components/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover"
import { cn } from "@workspace/ui/lib/utils"

import { MiniMonth } from "@/components/calendar/mini-month"
import { formatDateButton } from "@/components/calendar/event-sheet/format"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { addDays } from "@/lib/calendar/dates"

/**
 * A date as a button; pressing it opens the month, and choosing a day closes
 * it again. The band shows the span of the event, so picking the end reads
 * against the start.
 */
export function DateField({
  label,
  value,
  onSelect,
  span,
  className,
}: {
  label: string
  value: Date
  onSelect: (day: Date) => void
  /** First day and last day (inclusive) of the event, for the soft band. */
  span: { first: Date; last: Date }
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(value)

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Reopening starts on the month of the date, wherever you wandered.
        if (next) setMonth(value)
        setOpen(next)
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="lg"
            aria-label={`${label}: ${formatDateButton(value)}`}
            className={cn(
              "h-11 min-w-0 flex-1 justify-start rounded-lg px-3 font-normal",
              className
            )}
            {...SWIPE_IGNORE}
          />
        }
      >
        <span className="truncate">{formatDateButton(value)}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto gap-0 p-3">
        <MiniMonth
          month={month}
          onMonthChange={setMonth}
          selected={value}
          highlightRange={{ start: span.first, end: addDays(span.last, 1) }}
          onSelect={(day) => {
            onSelect(day)
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
