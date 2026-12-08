import { useState, type ComponentType, type ReactNode } from "react"

import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import {
  Popover,
  PopoverContent,
  PopoverTitle,
} from "@workspace/ui/components/popover"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { cn } from "@workspace/ui/lib/utils"

import { CalendarDot } from "@/components/calendar/calendar-dot"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { pad } from "@/lib/calendar/dates"

import {
  GRID_END_HOUR,
  GRID_START_HOUR,
  WEEK_DAYS,
  WEEK_START,
  type ProtoData,
  type ProtoEvent,
} from "./data"
import { EventSheet, type SheetSlots, type Slot } from "./event-sheet"

const HOUR_PX = 56
const HALF_PX = HOUR_PX / 2
const HOURS = GRID_END_HOUR - GRID_START_HOUR
const SLOTS = HOURS * 2
const GUTTER = "grid-cols-[3.25rem_repeat(5,minmax(0,1fr))]"
const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex"]

function clock(minutes: number) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}

function top(minutes: number) {
  return ((minutes - GRID_START_HOUR * 60) / 60) * HOUR_PX
}

function EventBlock({
  event,
  className,
  onOpen,
}: {
  event: ProtoEvent
  className?: string
  onOpen: (anchor: HTMLElement) => void
}) {
  const color = calendarColorStyle(event.calendar.color)
  const minutes = event.to - event.from
  return (
    <button
      type="button"
      onClick={(click) => onOpen(click.currentTarget)}
      className={cn(
        "pointer-events-auto absolute inset-x-0.5 z-10 flex cursor-pointer flex-col overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-left text-xs leading-tight outline-none focus-visible:ring-2 focus-visible:ring-ring",
        color.soft,
        color.accent,
        className
      )}
      style={{ top: top(event.from), height: (minutes / 60) * HOUR_PX - 2 }}
    >
      <span className="truncate font-medium">{event.title}</span>
      {minutes >= 45 ? (
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
          {clock(event.from)} – {clock(event.to)}
        </span>
      ) : null}
    </button>
  )
}

/** The saved event, read-only: what the description turned out to be. */
function PeekBody({
  event,
  Heading,
}: {
  event: ProtoEvent
  Heading: ComponentType<{ className?: string; children: ReactNode }>
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <CalendarDot color={event.calendar.color} />
        <span className="truncate">{event.calendar.name}</span>
      </div>
      <Heading className="font-display text-base leading-snug font-medium [overflow-wrap:anywhere]">
        {event.title}
      </Heading>
      <p className="font-mono text-xs text-muted-foreground tabular-nums">
        {WEEKDAYS[event.day]}, {clock(event.from)} – {clock(event.to)}
      </p>
      {event.description ? (
        <p className="max-h-72 overflow-y-auto text-sm leading-6 [overflow-wrap:anywhere] whitespace-pre-line">
          {event.description}
        </p>
      ) : null}
    </div>
  )
}

/**
 * A small fake week (Mon 7 to Fri 11 Dec 2026). Click a 30-minute slot and
 * the "Novo evento" sheet opens for one hour from there; saving puts the
 * event on the grid.
 */
export function Week({ data, ...variant }: { data: ProtoData } & SheetSlots) {
  const [created, setCreated] = useState<ProtoEvent[]>([])
  const [slot, setSlot] = useState<Slot | null>(null)
  const [opened, setOpened] = useState(0)
  const mobile = useIsMobile()
  // The peeked event stays set while the popover animates out.
  const [peek, setPeek] = useState<{
    event: ProtoEvent
    anchor: HTMLElement
  } | null>(null)
  const [peekOpen, setPeekOpen] = useState(false)
  const events = [...data.events, ...created]

  function open(day: number, from: number) {
    setOpened((count) => count + 1)
    setSlot({ id: opened + 1, day, from })
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center gap-4 px-4 pt-20 pb-28 sm:px-6">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="font-display text-lg font-semibold tracking-[-0.01em]">
          7 a 11 de dezembro
        </h1>
        <p className="truncate text-sm text-muted-foreground">
          {data.spaceName}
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

        <div className={cn("grid", GUTTER)}>
          <div className="relative" style={{ height: HOURS * HOUR_PX }}>
            {Array.from({ length: HOURS }, (_, hour) => (
              <span
                key={hour}
                className="absolute right-2 font-mono text-[11px] text-muted-foreground tabular-nums"
                style={{ top: hour * HOUR_PX + 2 }}
              >
                {pad(GRID_START_HOUR + hour)}:00
              </span>
            ))}
          </div>
          {Array.from({ length: WEEK_DAYS }, (_, day) => (
            <div
              key={day}
              className="relative overflow-hidden border-l"
              style={{
                height: HOURS * HOUR_PX,
                backgroundImage:
                  "linear-gradient(to bottom, var(--color-border) 1px, transparent 1px)",
                backgroundSize: `100% ${HOUR_PX}px`,
              }}
            >
              {Array.from({ length: SLOTS }, (_slot, index) => {
                const from = GRID_START_HOUR * 60 + index * 30
                return (
                  <button
                    key={from}
                    type="button"
                    tabIndex={index === 0 ? 0 : -1}
                    aria-label={`Novo evento, ${WEEKDAYS[day]} às ${clock(from)}`}
                    onClick={() => open(day, from)}
                    className="absolute inset-x-0 cursor-pointer outline-none hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.06]"
                    style={{ top: index * HALF_PX, height: HALF_PX }}
                  />
                )
              })}

              {slot && slot.day === day ? (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0.5 z-10 rounded-md border border-dashed border-foreground/40 bg-foreground/[0.04]"
                  style={{ top: top(slot.from), height: HOUR_PX - 2 }}
                />
              ) : null}

              {events
                .filter((event) => event.day === day)
                .map((event) => (
                  <EventBlock
                    key={event.id}
                    event={event}
                    onOpen={(anchor) => {
                      setPeek({ event, anchor })
                      setPeekOpen(true)
                    }}
                    className={
                      event.id.startsWith("new-")
                        ? "animate-quiet-fade"
                        : undefined
                    }
                  />
                ))}
            </div>
          ))}
        </div>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        Clique em um horário para criar um evento
      </p>

      {mobile ? (
        <Drawer open={peekOpen} onOpenChange={setPeekOpen} showSwipeHandle>
          <DrawerContent finalFocus={false}>
            <div className="px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]">
              {peek ? (
                <PeekBody event={peek.event} Heading={DrawerTitle} />
              ) : null}
            </div>
          </DrawerContent>
        </Drawer>
      ) : (
        <Popover open={peekOpen} onOpenChange={setPeekOpen}>
          <PopoverContent
            anchor={peek?.anchor}
            side="right"
            align="start"
            collisionPadding={12}
            className="w-80 gap-0"
          >
            {peek ? (
              <PeekBody event={peek.event} Heading={PopoverTitle} />
            ) : null}
          </PopoverContent>
        </Popover>
      )}

      <EventSheet
        data={data}
        slot={slot}
        onClose={() => setSlot(null)}
        onCreate={(event) => setCreated((list) => [...list, event])}
        {...variant}
      />
    </main>
  )
}
