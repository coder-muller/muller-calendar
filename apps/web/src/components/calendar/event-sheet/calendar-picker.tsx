import { IconCalendar, IconLock, IconUsers } from "@tabler/icons-react"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { cn } from "@workspace/ui/lib/utils"

import { FormRow } from "@/components/calendar/event-sheet/form-row"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { calendarColorStyle } from "@/lib/calendar/colors"
import type { Calendar } from "@/lib/calendar/types"

function Dot({ calendar }: { calendar: Calendar }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2.5 shrink-0 rounded-full",
        calendarColorStyle(calendar.color).dot
      )}
    />
  )
}

const VISIBILITY_COPY = {
  space: { icon: IconUsers, text: "Visível para todos do espaço" },
  private: { icon: IconLock, text: "Só você vê este evento" },
} as const

/**
 * Which calendar the event lives in. Every calendar the person can see is
 * offered, shared ones first; a private one carries a lock. Below it, one
 * line says who will see the event, and it changes with the choice.
 */
export function CalendarPicker({
  calendars,
  value,
  onChange,
  error,
  id,
}: {
  calendars: readonly Calendar[]
  value: string
  onChange: (calendarId: string) => void
  error?: string
  id: string
}) {
  const selected = calendars.find((calendar) => calendar.id === value)
  const copy = VISIBILITY_COPY[selected?.visibility ?? "space"]
  const Icon = copy.icon

  return (
    <FormRow icon={<IconCalendar aria-hidden className="size-5" />}>
      <div className="flex flex-col gap-1.5">
        <Select
          value={value}
          onValueChange={(next) => {
            if (typeof next === "string") onChange(next)
          }}
        >
          <SelectTrigger
            id={id}
            aria-label="Calendário"
            aria-invalid={error ? true : undefined}
            className="h-11 w-full rounded-lg px-3 text-sm *:data-[slot=select-value]:gap-2"
            {...SWIPE_IGNORE}
          >
            <SelectValue placeholder="Escolha um calendário">
              {(current: string | null) => {
                const calendar = calendars.find((item) => item.id === current)
                if (!calendar) return "Escolha um calendário"
                return (
                  <>
                    <Dot calendar={calendar} />
                    <span className="truncate">{calendar.name}</span>
                    {calendar.visibility === "private" ? (
                      <IconLock
                        aria-hidden
                        className="size-3.5 text-muted-foreground"
                      />
                    ) : null}
                  </>
                )
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} align="start">
            {calendars.map((calendar) => (
              <SelectItem
                key={calendar.id}
                value={calendar.id}
                // Dot and name line up with the trigger above (its 12px padding
                // plus a 1px border).
                className="pl-3.25 max-md:min-h-11"
              >
                <Dot calendar={calendar} />
                <span className="truncate">{calendar.name}</span>
                {calendar.visibility === "private" ? (
                  <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                    <IconLock aria-hidden className="size-3" />
                    Só você vê
                  </span>
                ) : null}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <p
          aria-live="polite"
          className="flex min-h-5 items-center gap-1.5 text-xs text-muted-foreground"
        >
          <span
            key={selected?.visibility ?? "space"}
            className="flex animate-quiet-fade items-center gap-1.5"
          >
            <Icon aria-hidden className="size-3.5 shrink-0" />
            {copy.text}
          </span>
        </p>

        {error ? (
          <p
            role="alert"
            className="animate-message-in text-xs text-destructive"
          >
            {error}
          </p>
        ) : null}
      </div>
    </FormRow>
  )
}
