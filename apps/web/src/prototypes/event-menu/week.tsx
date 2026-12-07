import { useState, type ComponentType } from "react"

import {
  ContextMenu,
  ContextMenuTrigger,
} from "@workspace/ui/components/context-menu"
import { cn } from "@workspace/ui/lib/utils"

import {
  cardPadding,
  EventCardBody,
} from "@/components/calendar/views/time-grid/event-card"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { formatTime } from "@/lib/calendar/dates"
import type { VisibleEvent } from "@/lib/calendar/types"
import { toast } from "@/lib/toast"

import {
  GRID_END_HOUR,
  GRID_START_HOUR,
  WEEK_DAYS,
  WEEK_START,
  type ProtoData,
} from "./data"
import type { MenuProps } from "./model"

const HOUR_PX = 56
const HOURS = GRID_END_HOUR - GRID_START_HOUR
const GUTTER = "grid-cols-[3.25rem_repeat(5,minmax(0,1fr))]"
const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex"]

function minutesOf(date: Date) {
  return date.getHours() * 60 + date.getMinutes()
}

function dayIndex(event: VisibleEvent) {
  return Math.round(
    (new Date(
      event.start.getFullYear(),
      event.start.getMonth(),
      event.start.getDate()
    ).getTime() -
      WEEK_START.getTime()) /
      86_400_000
  )
}

/**
 * One event on the grid, wrapped in its context menu. While the menu is open
 * the card keeps the real app's selected state (ring in its colour, raised).
 */
function EventSlot({
  event,
  data,
  Menu,
  open,
  onOpenChange,
  minutes,
  className,
  style,
}: {
  event: VisibleEvent
  data: ProtoData
  Menu: ComponentType<MenuProps>
  open: boolean
  onOpenChange: (open: boolean) => void
  minutes: number
  className?: string
  style?: React.CSSProperties
}) {
  const color = calendarColorStyle(event.calendar.color)
  const title = event.title.trim() || "Sem título"
  return (
    <ContextMenu open={open} onOpenChange={onOpenChange}>
      <ContextMenuTrigger
        render={
          <button
            type="button"
            aria-label={`${title}, ${
              event.allDay
                ? "dia inteiro"
                : `${formatTime(event.start)} a ${formatTime(event.end)}`
            }, ${event.calendar.name}${event.series ? ", repete" : ""}`}
            onClick={() => toast("Abriria o cartão do evento")}
          />
        }
        className={cn(
          "group absolute flex flex-col overflow-hidden rounded-md border-l-[3px] bg-card px-1.5 text-left outline-none",
          "transition-[transform,box-shadow] duration-150 ease-out-strong",
          "hover:z-20 hover:shadow-md focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]",
          cardPadding(minutes, true, false),
          color.accent,
          open && cn("z-20 shadow-md ring-2", color.ring),
          className
        )}
        style={style}
      >
        <EventCardBody
          event={event}
          minutes={minutes}
          columns={event.allDay ? 2 : 1}
          compact={event.allDay}
          narrow={false}
        />
      </ContextMenuTrigger>
      {/* Always mounted: the popup unmounts itself after its exit transition. */}
      <Menu event={event} data={data} close={() => onOpenChange(false)} />
    </ContextMenu>
  )
}

/**
 * A small fake week (Mon 7 to Fri 11 Dec 2026) to meet the menu in context:
 * the all-day strip, an hour grid and the event cards of the real app.
 */
export function Week({
  data,
  Menu,
}: {
  data: ProtoData
  Menu: ComponentType<MenuProps>
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const slot = (event: VisibleEvent) => ({
    event,
    data,
    Menu,
    open: openId === event.id,
    onOpenChange: (open: boolean) =>
      setOpenId((current) =>
        open ? event.id : current === event.id ? null : current
      ),
  })

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center gap-4 px-6 pt-20 pb-28">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-lg font-semibold tracking-[-0.01em]">
          7 a 11 de dezembro
        </h1>
        <p className="text-sm text-muted-foreground">
          Clique com o botão direito em um evento
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className={cn("grid border-b", GUTTER)}>
          <div />
          {WEEKDAYS.map((name, index) => (
            <div
              key={name}
              className="flex items-center gap-1.5 border-l px-2 py-2 text-xs text-muted-foreground"
            >
              {name}
              <span
                className={cn(
                  "flex size-6 items-center justify-center rounded-full text-sm font-medium text-foreground tabular-nums",
                  index === 0 && "bg-foreground text-background"
                )}
              >
                {WEEK_START.getDate() + index}
              </span>
            </div>
          ))}
        </div>

        <div className={cn("grid border-b", GUTTER)}>
          <div className="px-2 py-2 text-[11px] leading-6 text-muted-foreground">
            Dia todo
          </div>
          {Array.from({ length: WEEK_DAYS }, (_, day) => (
            <div key={day} className="relative min-h-9 border-l p-0.5">
              {data.events
                .filter((event) => event.allDay && dayIndex(event) === day)
                .map((event) => (
                  <div key={event.id} className="relative h-6">
                    <EventSlot
                      {...slot(event)}
                      minutes={30}
                      className="inset-0"
                    />
                  </div>
                ))}
            </div>
          ))}
        </div>

        <div className={cn("grid", GUTTER)}>
          <div className="relative" style={{ height: HOURS * HOUR_PX }}>
            {Array.from({ length: HOURS }, (_, hour) => (
              <span
                key={hour}
                className="absolute right-2 font-mono text-[11px] text-muted-foreground tabular-nums"
                style={{ top: hour * HOUR_PX + 2 }}
              >
                {String(GRID_START_HOUR + hour).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          {Array.from({ length: WEEK_DAYS }, (_, day) => (
            <div
              key={day}
              className="relative border-l"
              style={{
                height: HOURS * HOUR_PX,
                backgroundImage:
                  "linear-gradient(to bottom, var(--color-border) 1px, transparent 1px)",
                backgroundSize: `100% ${HOUR_PX}px`,
              }}
            >
              {data.events
                .filter((event) => !event.allDay && dayIndex(event) === day)
                .map((event) => {
                  const minutes = minutesOf(event.end) - minutesOf(event.start)
                  return (
                    <EventSlot
                      key={event.id}
                      {...slot(event)}
                      minutes={minutes}
                      className="inset-x-0.5"
                      style={{
                        top:
                          ((minutesOf(event.start) - GRID_START_HOUR * 60) /
                            60) *
                          HOUR_PX,
                        height: (minutes / 60) * HOUR_PX - 2,
                      }}
                    />
                  )
                })}
            </div>
          ))}
        </div>
      </div>
    </main>
  )
}
