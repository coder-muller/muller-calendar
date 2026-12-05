import { IconLock, IconPlus, IconVideo } from "@tabler/icons-react"
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@workspace/ui/components/popover"
import { cn } from "@workspace/ui/lib/utils"
import { useRef, useState } from "react"
import type { CSSProperties } from "react"

import { useCanCreateEvent } from "@/components/calendar/event-sheet/use-can-create-event"
import { calendarColorStyle } from "@/lib/calendar/colors"

import { RepeatGlyph } from "../repeat-glyph"
import { formatItemTime, itemsForDay } from "./month-items"
import type { MonthItem } from "./month-items"

const dayTitleFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
})

/**
 * "+N mais" of a month cell. The popover grows from the trigger (Base UI sets
 * the transform origin there) and lists every event of the day.
 */
export function DayMorePopover({
  day,
  items,
  hidden,
  style,
  onOpenEvent,
  onCreate,
}: {
  day: Date
  /** Every item of the day, ghost included (it is filtered here). */
  items: MonthItem[]
  hidden: number
  /** Grid placement. */
  style: CSSProperties
  onOpenEvent: (item: MonthItem, anchor: HTMLElement) => void
  onCreate: (day: Date) => void
}) {
  const [open, setOpen] = useState(false)
  // The list closes on pick, so the card anchors to the trigger that stays.
  const triggerRef = useRef<HTMLButtonElement>(null)
  const canCreate = useCanCreateEvent()
  const dayItems = open
    ? itemsForDay(
        items.filter((item) => !item.ghost),
        day
      )
    : []

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        ref={triggerRef}
        data-event-peek-anchor=""
        style={style}
        className="pointer-events-auto mx-0.5 flex h-[22px] min-w-0 items-center rounded-md px-1.5 text-left text-xs leading-none font-medium text-muted-foreground transition-[background-color,color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none select-none hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.97] aria-expanded:bg-foreground/[0.08] aria-expanded:text-foreground"
      >
        <span className="truncate">+{hidden} mais</span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className="w-72 max-w-[calc(100vw-1rem)] gap-0 p-0"
      >
        <div className="px-3 pt-3 pb-2">
          <PopoverTitle className="text-sm font-medium first-letter:uppercase">
            {dayTitleFormat.format(day)}
          </PopoverTitle>
        </div>
        <ul className="flex max-h-64 flex-col gap-px overflow-y-auto overscroll-contain px-1 pb-1">
          {dayItems.map((item) => {
            const color = calendarColorStyle(item.color)
            return (
              <li key={item.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    if (triggerRef.current) {
                      onOpenEvent(item, triggerRef.current)
                    }
                  }}
                  className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left transition-[background-color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none hover:bg-muted focus-visible:bg-muted active:scale-[0.99]"
                >
                  <span
                    aria-hidden
                    className={cn("size-2 shrink-0 rounded-full", color.dot)}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {item.title}
                  </span>
                  {item.isPrivate ? (
                    <IconLock
                      aria-label="Calendário privado"
                      className="size-3.5 shrink-0 text-muted-foreground"
                    />
                  ) : null}
                  {item.hasVideo ? (
                    <IconVideo
                      aria-label="Com videochamada"
                      className="size-3.5 shrink-0 text-muted-foreground"
                    />
                  ) : null}
                  {item.repeats ? <RepeatGlyph className="size-3.5" /> : null}
                  <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                    {formatItemTime(item, day)}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        {canCreate ? (
          <div className="border-t p-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onCreate(day)
              }}
              className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm text-muted-foreground transition-[background-color,color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none hover:bg-muted hover:text-foreground focus-visible:bg-muted active:scale-[0.99]"
            >
              <IconPlus className="size-4" />
              Novo evento
            </button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
