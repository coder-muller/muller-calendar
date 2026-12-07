import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react"
import { createPortal } from "react-dom"
import { DndContext, DragOverlay } from "@dnd-kit/core"
import { useReducedMotion } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { useCanCreateEvent } from "@/components/calendar/event-sheet/use-can-create-event"
import { useEventSheet } from "@/components/calendar/event-sheet/event-sheet-provider"
import {
  addDays,
  differenceInMinutes,
  formatDuration,
  formatTimeRange,
  isSameDay,
  minutesOfDay,
  toDateKey,
} from "@/lib/calendar/dates"
import {
  isLaneItem,
  layoutDay,
  layoutLanes,
  reuseOverflow,
  reusePlacements,
} from "@/lib/calendar/layout"
import type { DayOverflow, TimedPlacement } from "@/lib/calendar/layout"
import type { VisibleEvent } from "@/lib/calendar/types"

import { AllDayStrip, type AllDayDraft } from "./all-day-strip"
import { DayColumn } from "./day-column"
import { DragOverlayCard } from "./drag-overlay-card"
import { DropSlot, ResizeChip } from "./drop-slot"
import { MIN_BLOCK_MINUTES, MINUTES_PER_DAY } from "./geometry"
import { GhostBlock } from "./ghost-block"
import { HourLabels, HourLines } from "./grid-lines"
import { NowLine } from "./now-line"
import { TimeGridHeader } from "./time-grid-header"
import { useTodayKey } from "./use-clock"
import { useEventDnd } from "./use-event-dnd"
import { useMoveEvent } from "../use-move-event"
import { useGridGestures } from "./use-grid-gestures"

/**
 * Where the grid was scrolled last. Paging between weeks (or switching
 * between day and week) remounts the grid under the slide; remembering it
 * keeps the hour you were looking at in place.
 */
let savedScrollTop: number | null = null

/** Under this column width (px) overlapping events stop cascading. */
const NARROW_COLUMN_PX = 120

/** Today's now-line minus 1.5 h, else 07:30. */
const FALLBACK_MINUTES = 7.5 * 60
const LEAD_MINUTES = 90

/** The same `days` array while its dates are the same, whatever the identity. */
function useStableDays(days: Date[]): Date[] {
  const key = days.map(toDateKey).join(",")
  const [stable, setStable] = useState({ key, days })
  if (stable.key !== key) {
    // Adjusting state while rendering: React re-renders at once with it.
    setStable({ key, days })
    return days
  }
  return stable.days
}

export function TimeGridView({
  days: daysProp,
  events,
  onOpenDay,
}: {
  days: Date[]
  events: VisibleEvent[]
  onOpenDay: (day: Date) => void
}) {
  const days = useStableDays(daysProp)
  // Seven columns (a desktop week) get the tiny block; three or fewer fit
  // the regular one.
  const compact = days.length > 3
  const todayKey = useTodayKey()

  const sheet = useEventSheet()
  const { activeEventId, draft, draftColor } = sheet
  // Handlers read the sheet through a ref, so columns and blocks keep stable
  // callbacks while the live draft changes under them.
  const sheetRef = useRef(sheet)
  useLayoutEffect(() => {
    sheetRef.current = sheet
  })

  const moveEvent = useMoveEvent("Não foi possível atualizar o evento.")

  const scrollerRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  const onOpenDayRef = useRef(onOpenDay)
  useLayoutEffect(() => {
    onOpenDayRef.current = onOpenDay
  })
  const openDay = useCallback((day: Date) => onOpenDayRef.current(day), [])

  // A column under ~120px cannot cascade: it lays overlaps out side by side.
  const [narrow, setNarrow] = useState(false)
  useLayoutEffect(() => {
    const grid = gridRef.current
    if (!grid || days.length < 2) {
      setNarrow(false)
      return undefined
    }
    const measure = () =>
      setNarrow(grid.clientWidth / days.length < NARROW_COLUMN_PX)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(grid)
    return () => observer.disconnect()
  }, [days.length])

  // A relayout hands back the previous placement objects (and day arrays)
  // for every block that did not change, so the memoized columns and blocks
  // skip a refetch or a resize that left their events alone.
  // (A cache that lives and dies with the view, written from the memo below.)
  const [previousLayout] = useState(
    () =>
      new Map<
        "last",
        {
          key: string
          columns: TimedPlacement<VisibleEvent>[][]
          overflow: DayOverflow[][]
        }
      >()
  )
  const layout = useMemo(() => {
    const laneItems = events.filter(isLaneItem)
    const timed = events.filter((event) => !isLaneItem(event))
    const perDay = days.map((day) =>
      layoutDay(timed, day, { minMinutes: MIN_BLOCK_MINUTES, narrow })
    )
    // Only the same days can share placements: another day is another column.
    const key = days.map((day) => day.getTime()).join(",")
    const last = previousLayout.get("last")
    const before = last?.key === key ? last : null
    const columns = perDay.map((day, index) =>
      reusePlacements(before?.columns[index], day.placements)
    )
    const overflow = perDay.map((day, index) =>
      reuseOverflow(before?.overflow[index], day.overflow)
    )
    previousLayout.set("last", { key, columns, overflow })
    return {
      lanes: layoutLanes(laneItems, days),
      columns,
      overflow,
      byId: new Map(timed.map((event) => [event.id, event])),
    }
  }, [events, days, narrow, previousLayout])

  const openEvent = useCallback(
    (event: VisibleEvent, anchor: HTMLElement) =>
      sheetRef.current.openPeek(event, anchor),
    []
  )
  const createRange = useCallback(
    (start: Date, end: Date) =>
      sheetRef.current.openCreate({ start, end, allDay: false }),
    []
  )
  const createAllDay = useCallback(
    (day: Date) =>
      sheetRef.current.openCreate({
        start: day,
        end: addDays(day, 1),
        allDay: true,
      }),
    []
  )
  const commit = useCallback(
    (event: VisibleEvent, start: Date, end: Date) => {
      void moveEvent(event, start, end)
    },
    [moveEvent]
  )

  const reduce = useReducedMotion() ?? false

  const canCreate = useCanCreateEvent()
  const creating = useGridGestures({
    gridRef,
    days,
    onCreate: createRange,
    enabled: canCreate,
  })
  const { drag, dndProps, dropAnimation } = useEventDnd({
    gridRef,
    scrollerRef,
    days,
    columns: layout.columns,
    eventsById: layout.byId,
    narrow,
    reduce,
    onCommit: commit,
  })

  // A bottom edge being dragged: the block's pixel height follows the snap.
  const resize = drag?.kind === "resize" ? drag : null
  const resizeMinutes = resize
    ? Math.max(
        MIN_BLOCK_MINUTES,
        Math.min(
          differenceInMinutes(resize.end, resize.start),
          MINUTES_PER_DAY - minutesOfDay(resize.start)
        )
      )
    : 0
  const resizeHeight = resize
    ? (resizeMinutes * resize.geometry.gridHeight) / MINUTES_PER_DAY - 2
    : null

  const draftIsLane =
    draft !== null &&
    isLaneItem({
      id: "draft",
      allDay: draft.allDay,
      start: draft.start,
      end: draft.end,
    })
  const draftTimed = draft && !draftIsLane ? draft : null
  const draftStart = draft?.start
  const draftEnd = draft?.end
  const draftStrip = useMemo<AllDayDraft | null>(
    () =>
      draftStart && draftEnd && draftIsLane
        ? { start: draftStart, end: draftEnd, color: draftColor }
        : null,
    [draftStart, draftEnd, draftIsLane, draftColor]
  )

  // Before the first paint: now - 1.5 h when today is on screen, else 07:30.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    const body = bodyRef.current
    if (!scroller || !body) {
      return
    }
    if (savedScrollTop !== null) {
      scroller.scrollTop = savedScrollTop
      return
    }
    const now = new Date()
    const todayVisible = days.some((day) => isSameDay(day, now))
    const minutes = todayVisible
      ? Math.max(0, minutesOfDay(now) - LEAD_MINUTES)
      : FALLBACK_MINUTES
    scroller.scrollTop = (minutes / 60) * (body.offsetHeight / 24)
  }, [days])

  let ghost = null
  if (creating) {
    ghost = (
      <GhostBlock
        key="create"
        days={days}
        start={creating.start}
        end={creating.end}
        color={draftColor}
        reduce={reduce}
        label={`${formatTimeRange(creating.start, creating.end)} · ${formatDuration(
          differenceInMinutes(creating.end, creating.start)
        )}`}
      />
    )
  } else if (draftTimed) {
    ghost = (
      <GhostBlock
        key="create"
        days={days}
        start={draftTimed.start}
        end={draftTimed.end}
        color={draftColor}
        reduce={reduce}
      />
    )
  }

  return (
    <DndContext {...dndProps}>
      <div
        ref={scrollerRef}
        onScroll={(event) => {
          savedScrollTop = event.currentTarget.scrollTop
        }}
        className={cn(
          "relative h-full min-h-0 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain",
          "[--grid-height:calc(var(--hour)*24)] [--gutter:2.25rem] [--hour:56px] [--lane:22px] md:[--gutter:3.5rem]",
          "pointer-coarse:[--hour:52px] pointer-coarse:[--lane:26px]"
        )}
      >
        <div className="sticky top-0 z-30 border-b border-border bg-background">
          <TimeGridHeader days={days} todayKey={todayKey} onOpenDay={openDay} />
          <AllDayStrip
            days={days}
            lanes={layout.lanes}
            draft={draftStrip}
            activeEventId={activeEventId}
            onOpenEvent={openEvent}
            onCreate={createAllDay}
          />
        </div>

        <div
          ref={bodyRef}
          className="relative isolate grid h-(--grid-height)"
          style={{ gridTemplateColumns: "var(--gutter) minmax(0, 1fr)" }}
        >
          <div className="relative">
            <HourLabels />
          </div>
          <div
            ref={gridRef}
            className={cn(
              "relative grid h-(--grid-height) select-none [-webkit-touch-callout:none]",
              "[&[data-drag=move]_*]:cursor-grabbing! [&[data-drag=resize]_*]:cursor-ns-resize!"
            )}
            style={
              {
                gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
              } satisfies CSSProperties
            }
          >
            <HourLines />
            {days.map((day, index) => (
              <DayColumn
                key={day.getTime()}
                day={day}
                placements={layout.columns[index] ?? []}
                overflow={layout.overflow[index] ?? []}
                compact={compact}
                today={toDateKey(day) === todayKey}
                activeEventId={activeEventId}
                draggingId={drag?.kind === "move" ? drag.event.id : null}
                landing={drag?.phase === "landing"}
                resizeId={
                  resize && resize.dayIndex === index ? resize.event.id : null
                }
                resizeHeight={
                  resize && resize.dayIndex === index ? resizeHeight : null
                }
                reduce={reduce}
                onOpenEvent={openEvent}
                onOpenDay={openDay}
              />
            ))}
            {drag?.kind === "move" && (
              <DropSlot
                geometry={drag.geometry}
                box={drag.box}
                dayIndex={drag.dayIndex}
                startMinutes={minutesOfDay(drag.start)}
                reduce={reduce}
              />
            )}
            {resize && (
              <ResizeChip
                geometry={resize.geometry}
                dayIndex={resize.dayIndex}
                startMinutes={minutesOfDay(resize.start)}
                end={resize.end}
                minutes={differenceInMinutes(resize.end, resize.start)}
                reduce={reduce}
              />
            )}
            {ghost}
          </div>
          <NowLine days={days} />
        </div>
      </div>
      {createPortal(
        // Portalled: the swipe pager transforms its content, which would
        // become the containing block of this fixed-position overlay.
        <DragOverlay dropAnimation={dropAnimation} zIndex={60}>
          {drag?.kind === "move" && (
            <DragOverlayCard
              event={drag.event}
              start={drag.start}
              end={drag.end}
              minutes={drag.geometry.minutes}
              columns={drag.geometry.overlap}
              compact={compact}
              narrow={narrow}
              chipBelow={minutesOfDay(drag.start) < 45}
              reduce={reduce}
            />
          )}
        </DragOverlay>,
        document.body
      )}
    </DndContext>
  )
}
