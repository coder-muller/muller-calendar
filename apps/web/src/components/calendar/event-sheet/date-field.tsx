import { useState } from "react"

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover"
import { cn } from "@workspace/ui/lib/utils"

import { MiniMonth } from "@/components/calendar/mini-month"
import { formatDateButton } from "@/components/calendar/event-sheet/format"
import { PILL } from "@/components/calendar/event-sheet/pill"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { addDays } from "@/lib/calendar/dates"

/**
 * A date as a pill: "qui, 3 de dez". Pressing it opens the month, and
 * choosing a day closes it again. The band shows the span of the event, so
 * picking the end reads against the start. On a very narrow row the weekday
 * gives way ("3 de dez") before anything wraps.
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

  const text = formatDateButton(value)
  const comma = text.indexOf(", ")
  const weekday = comma === -1 ? "" : text.slice(0, comma + 2)
  const rest = comma === -1 ? text : text.slice(comma + 2)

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
          <button
            type="button"
            aria-label={`${label}: ${text}`}
            className={cn(PILL, "min-w-0 justify-start", className)}
            {...SWIPE_IGNORE}
          />
        }
      >
        <span className="truncate">
          <span className="max-[24rem]:hidden">{weekday}</span>
          {rest}
        </span>
      </PopoverTrigger>
      {/* A fixed width: the month's table fills its box, so `w-auto` would
          stretch it to the whole viewport. 288px is the sidebar's month. */}
      <PopoverContent
        align="end"
        className="w-72 max-w-[calc(100vw-1.5rem)] gap-0 rounded-xl p-2"
      >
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
