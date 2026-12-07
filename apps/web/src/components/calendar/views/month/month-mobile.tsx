import { IconChevronRight, IconLock, IconVideo } from "@tabler/icons-react"
import { useDraggable, useDroppable } from "@dnd-kit/core"
import { Button } from "@workspace/ui/components/button"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { cn } from "@workspace/ui/lib/utils"
import { useMemo, useState } from "react"

import {
  NO_WRITABLE_CALENDAR,
  useCanCreateEvent,
} from "@/components/calendar/event-sheet/use-can-create-event"
import { calendarColorStyle } from "@/lib/calendar/colors"
import {
  atMinutes,
  formatDayLong,
  formatWeekdayShort,
  isSameDay,
  isSameMonth,
  toDateKey,
} from "@/lib/calendar/dates"

import { useEventSheet } from "../../event-sheet/event-sheet-provider"
import { RepeatGlyph } from "../repeat-glyph"
import { useEventKeys } from "../use-event-keys"
import { useToday } from "@/components/calendar/use-calendar-nav"
import { useMonthDrag } from "./month-drag"
import { formatAgendaTimes, itemsForDay } from "./month-items"
import type { MonthItem } from "./month-items"

const MAX_DOTS = 3

/**
 * Month on a phone, Apple Calendar style: a compact grid of day numbers with
 * up to three dots, and the selected day's agenda right below it.
 */
export function MonthMobile({
  days,
  anchor,
  dimOutsideMonth,
  items,
  loading,
  onOpenDay,
}: {
  days: Date[]
  anchor: Date
  dimOutsideMonth: boolean
  items: MonthItem[]
  loading: boolean
  onOpenDay: (day: Date) => void
}) {
  const { openCreate, openPeek, activeEventId } = useEventSheet()
  const canCreate = useCanCreateEvent()
  const today = useToday()

  // The selected day is whatever was tapped, as long as it is still on
  // screen; navigating swaps the whole view, so a stale pick never survives.
  // Without a pick: in a month, the anchor (it sits in the month on screen);
  // in a custom run of weeks the anchor is only the first day of the first
  // week, so prefer today when visible, else the first visible day. Any day of
  // either month can be picked: the agenda keys on the day, not on a month.
  const [pick, setPick] = useState<Date | null>(null)
  const fallback = dimOutsideMonth
    ? anchor
    : (days.find((day) => isSameDay(day, today)) ?? days[0] ?? anchor)
  const selected =
    pick && days.some((day) => isSameDay(day, pick)) ? pick : fallback

  const itemsByDay = useMemo(() => {
    const map = new Map<string, MonthItem[]>()
    for (const day of days) {
      map.set(toDateKey(day), itemsForDay(items, day))
    }
    return map
  }, [days, items])

  const agenda =
    itemsByDay.get(toDateKey(selected)) ?? itemsForDay(items, selected)

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
      <div className="shrink-0 border-b px-2 pb-1">
        <div className="grid grid-cols-7">
          {days.slice(0, 7).map((day) => (
            <div
              key={day.getDay()}
              className="flex h-7 items-center justify-center text-[10px] font-medium tracking-wide text-muted-foreground"
            >
              {formatWeekdayShort(day)}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const dayItems = itemsByDay.get(toDateKey(day)) ?? []
            return (
              <DayCell
                key={toDateKey(day)}
                day={day}
                inMonth={!dimOutsideMonth || isSameMonth(day, anchor)}
                isToday={isSameDay(day, today)}
                isSelected={isSameDay(day, selected)}
                items={loading ? [] : dayItems}
                onSelect={setPick}
              />
            )
          })}
        </div>
      </div>

      <section
        key={toDateKey(selected)}
        aria-label={formatDayLong(selected)}
        className="flex min-h-48 flex-1 animate-quiet-fade flex-col pb-[env(safe-area-inset-bottom)]"
      >
        <header className="flex items-center justify-between gap-2 px-4 pt-3 pb-1">
          <h2 className="min-w-0 truncate text-sm font-medium first-letter:uppercase">
            {formatDayLong(selected)}
          </h2>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Abrir o dia"
            onClick={() => onOpenDay(selected)}
            className="-mr-1 size-11 text-muted-foreground"
          >
            <IconChevronRight />
          </Button>
        </header>

        {loading ? (
          <AgendaSkeleton />
        ) : agenda.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 px-6 py-8 text-center">
            <p className="text-sm text-muted-foreground">
              Nada marcado neste dia
            </p>
            {canCreate ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-11 px-3 text-sm"
                onClick={() =>
                  openCreate({
                    allDay: false,
                    start: atMinutes(selected, 9 * 60),
                    end: atMinutes(selected, 10 * 60),
                  })
                }
              >
                Novo evento
              </Button>
            ) : (
              <p className="max-w-56 text-xs text-pretty text-muted-foreground">
                {NO_WRITABLE_CALENDAR}
              </p>
            )}
          </div>
        ) : (
          <ul className="flex flex-col px-2 pb-3">
            {agenda.map((item) => (
              <li key={item.id} className="min-w-0">
                <AgendaRow
                  item={item}
                  day={selected}
                  active={activeEventId === item.id}
                  onOpen={(element) => {
                    if (item.event) {
                      openPeek(item.event, element)
                    }
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function DayCell({
  day,
  inMonth,
  isToday,
  isSelected,
  items,
  onSelect,
}: {
  day: Date
  inMonth: boolean
  isToday: boolean
  isSelected: boolean
  items: MonthItem[]
  onSelect: (day: Date) => void
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `day:${toDateKey(day)}`,
    data: { day },
  })
  const dots = items.slice(0, MAX_DOTS)
  const more = items.length > MAX_DOTS

  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={() => onSelect(day)}
      aria-label={`${formatDayLong(day)}${items.length > 0 ? `, ${items.length} ${items.length === 1 ? "evento" : "eventos"}` : ""}`}
      aria-pressed={isSelected}
      aria-current={isToday ? "date" : undefined}
      className="group flex h-[52px] min-w-0 flex-col items-center gap-0.5 pt-1 outline-none select-none"
    >
      <span
        className={cn(
          "flex size-8 items-center justify-center rounded-full font-mono text-sm leading-none tabular-nums transition-[background-color,color,scale,box-shadow] duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-focus-visible:ring-2 group-focus-visible:ring-ring/60 group-active:scale-[0.9]",
          isOver &&
            "scale-[1.18] bg-muted ring-2 ring-foreground/30 motion-reduce:scale-100",
          isSelected
            ? "bg-primary font-medium text-primary-foreground"
            : isToday
              ? "bg-muted font-semibold text-foreground"
              : inMonth
                ? "text-foreground"
                : "text-muted-foreground/50"
        )}
      >
        {day.getDate()}
      </span>
      <span aria-hidden className="flex h-1.5 items-center gap-[3px]">
        {dots.map((item) => (
          <span
            key={item.id}
            className={cn(
              "size-[5px] rounded-full",
              calendarColorStyle(item.color).dot,
              !inMonth && "opacity-60"
            )}
          />
        ))}
        {more ? (
          <span className="text-[8px] leading-none font-semibold text-muted-foreground">
            +
          </span>
        ) : null}
      </span>
    </button>
  )
}

const ROW_BASE =
  "flex min-h-14 w-full min-w-0 items-stretch gap-3 rounded-xl px-2 py-2 text-left select-none"

/** Long-press an event and carry it onto a day of the grid above. */
function AgendaRow({
  item,
  day,
  active,
  onOpen,
}: {
  item: MonthItem
  day: Date
  active: boolean
  onOpen: (anchor: HTMLElement) => void
}) {
  const { activeItemId, recentlyDragged } = useMonthDrag()
  const canDrag = item.event?.canEdit === true
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `agenda:${item.id}`,
    disabled: !canDrag,
    data: {
      item,
      from: day,
      overlay: (
        <div
          className={cn(
            ROW_BASE,
            "size-full bg-card shadow-[0_16px_32px_-8px_rgb(0_0_0/0.32),0_4px_10px_rgb(0_0_0/0.12)] ring-1 ring-foreground/10 dark:shadow-[0_16px_32px_-8px_rgb(0_0_0/0.7)]"
          )}
        >
          <AgendaRowBody item={item} day={day} />
        </div>
      ),
    },
  })

  // E and Delete join dnd-kit's key handler instead of replacing it.
  const onKeyDown = useEventKeys(
    item.event,
    canDrag ? listeners?.onKeyDown : undefined
  )

  return (
    <button
      ref={setNodeRef}
      // Read-only rows are plain buttons: no "draggable" role or hint.
      {...(canDrag ? attributes : undefined)}
      {...(canDrag ? listeners : undefined)}
      type="button"
      aria-haspopup="dialog"
      data-event-peek-anchor=""
      data-event-key={item.event?.id}
      data-drag={isDragging ? "" : undefined}
      onClick={(e) => {
        if (activeItemId !== null || recentlyDragged()) {
          return
        }
        onOpen(e.currentTarget)
      }}
      onKeyDown={onKeyDown}
      className={cn(
        ROW_BASE,
        "transition-[background-color,scale,opacity] duration-150 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.99] active:bg-muted",
        active && "bg-muted",
        activeItemId === item.id && "opacity-35"
      )}
    >
      <AgendaRowBody item={item} day={day} />
    </button>
  )
}

function AgendaRowBody({ item, day }: { item: MonthItem; day: Date }) {
  const color = calendarColorStyle(item.color)
  const times = formatAgendaTimes(item, day)

  return (
    <>
      <span
        className={cn(
          "flex w-14 shrink-0 flex-col justify-center",
          times.allDay
            ? "text-xs text-muted-foreground"
            : "font-mono text-xs tabular-nums"
        )}
      >
        <span className={times.allDay ? undefined : "text-foreground"}>
          {times.top}
        </span>
        {times.bottom ? (
          <span className="text-muted-foreground">{times.bottom}</span>
        ) : null}
      </span>
      <span
        aria-hidden
        className={cn("w-[3px] shrink-0 rounded-full", color.dot)}
      />
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
        <span className="line-clamp-2 text-sm leading-snug font-medium [overflow-wrap:anywhere]">
          {item.title}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {item.calendarName}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 self-center text-muted-foreground">
        {item.isPrivate ? (
          <IconLock aria-label="Calendário privado" className="size-4" />
        ) : null}
        {item.hasVideo ? (
          <IconVideo aria-label="Com videochamada" className="size-4" />
        ) : null}
        {item.repeats ? <RepeatGlyph className="size-4" /> : null}
      </span>
    </>
  )
}

function AgendaSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-4 pt-2" aria-hidden>
      {[72, 56, 64].map((width) => (
        <div key={width} className="flex items-center gap-3">
          <Skeleton className="h-8 w-11 shrink-0" />
          <Skeleton className="h-8 w-[3px] shrink-0 rounded-full" />
          <Skeleton className="h-4" style={{ width: `${width}%` }} />
        </div>
      ))}
    </div>
  )
}
