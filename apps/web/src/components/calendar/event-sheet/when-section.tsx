import { useId, useRef, type ReactNode } from "react"
import { IconClock } from "@tabler/icons-react"

import { Switch } from "@workspace/ui/components/switch"
import { cn } from "@workspace/ui/lib/utils"

import { DateField } from "@/components/calendar/event-sheet/date-field"
import { FormRow } from "@/components/calendar/event-sheet/form-row"
import {
  durationMinutes,
  lastDay,
  rememberTimes,
  setDuration,
  setEndDay,
  setEndMinutes,
  setStartDay,
  setStartMinutes,
  toAllDay,
  toTimed,
  type Schedule,
  type TimeMemory,
} from "@/components/calendar/event-sheet/schedule"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { TimeField } from "@/components/calendar/event-sheet/time-field"
import { formatDuration, startOfDay } from "@/lib/calendar/dates"

const QUICK_DURATIONS = [
  { minutes: 15, label: "15 min" },
  { minutes: 30, label: "30 min" },
  { minutes: 60, label: "1 h" },
  { minutes: 120, label: "2 h" },
] as const

/**
 * Height and opacity together, 200ms, same curve as everything else. Collapsed
 * content is `inert`, so it cannot be tabbed into while it is invisible. The
 * small negative margin gives focus rings room inside the clip.
 */
function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-out-strong",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
      )}
    >
      <div className="-m-1 min-h-0 overflow-hidden p-1">{children}</div>
    </div>
  )
}

/** One "Início" / "Fim" row: a date button and, when timed, a time field. */
function WhenRow({
  label,
  allDay,
  date,
  span,
  time,
}: {
  label: string
  allDay: boolean
  date: { value: Date; onSelect: (day: Date) => void }
  span: { first: Date; last: Date }
  time: ReactNode
}) {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
    <div role="group" aria-label={label} className="flex items-center gap-3">
      <span aria-hidden className="w-9 shrink-0 text-xs text-muted-foreground">
        {label}
      </span>
      {/* The time column folds away (and the date takes the room) in the
          same 200ms; padding folds with it so no gap is left behind. */}
      <div
        data-all-day={allDay || undefined}
        className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_7rem] transition-[grid-template-columns] duration-200 ease-out-strong data-all-day:grid-cols-[minmax(0,1fr)_0rem]"
      >
        <DateField
          label={label}
          value={date.value}
          onSelect={date.onSelect}
          span={span}
        />
        <div
          inert={allDay}
          data-all-day={allDay || undefined}
          className="min-w-0 pl-2 transition-[opacity,padding] duration-200 ease-out-strong data-all-day:overflow-hidden data-all-day:pl-0 data-all-day:opacity-0"
        >
          {time}
        </div>
      </div>
    </div>
  )
}

/** The duration shown as a quiet chip; a new value fades in over the old. */
function DurationChip({ text }: { text: string }) {
  return (
    <output
      aria-label={`Duração: ${text}`}
      className="inline-flex h-7 items-center rounded-full bg-muted px-2.5 text-xs text-muted-foreground"
    >
      <span key={text} className="animate-quiet-fade font-mono tabular-nums">
        {text}
      </span>
    </output>
  )
}

/** 15 min · 30 min · 1 h · 2 h, with a highlight that slides to the match. */
function QuickDurations({
  current,
  onPick,
}: {
  current: number
  onPick: (minutes: number) => void
}) {
  const index = QUICK_DURATIONS.findIndex((item) => item.minutes === current)

  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="group"
      aria-label="Duração rápida"
      className="relative grid w-full max-w-64 grid-cols-4 rounded-lg bg-muted p-0.5"
      {...SWIPE_IGNORE}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-0.5 left-0.5 w-[calc((100%-0.25rem)/4)] rounded-md bg-card shadow-xs transition-[transform,opacity] duration-200 ease-out-strong",
          index === -1 && "opacity-0"
        )}
        style={{
          transform: `translateX(${Math.max(index, 0) * 100}%)`,
        }}
      />
      {QUICK_DURATIONS.map((item) => (
        <button
          key={item.minutes}
          type="button"
          aria-pressed={item.minutes === current}
          onClick={() => onPick(item.minutes)}
          className={cn(
            "relative h-8 rounded-md text-xs font-medium text-muted-foreground transition-[color,scale] duration-150 ease-out outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.96] pointer-coarse:h-10",
            item.minutes === current && "text-foreground"
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

/**
 * The "when" of the form: all-day switch, start and end (date + time, each
 * independent so events cross days), the duration and, while creating, the
 * quick durations. Controlled: the form owns the schedule.
 */
export function WhenSection({
  schedule,
  onChange,
  quickDurations,
}: {
  schedule: Schedule
  onChange: (schedule: Schedule) => void
  quickDurations: boolean
}) {
  const { allDay } = schedule
  const switchId = useId()
  const endRef = useRef<HTMLDivElement>(null)
  // The times of the timed event, kept while it is all-day for a moment.
  const memory = useRef<TimeMemory>(rememberTimes(schedule))

  function apply(next: Schedule) {
    if (!next.allDay) memory.current = rememberTimes(next)
    onChange(next)
  }

  function applyEnd({
    schedule: next,
    clamped,
  }: {
    schedule: Schedule
    clamped: boolean
  }) {
    apply(next)
    if (clamped) shake()
  }

  /** A gentle no: the end cannot come before the start. */
  function shake() {
    const element = endRef.current
    if (!element) return
    element.classList.remove("animate-shake")
    // Reading a layout property restarts the animation if it is mid-flight.
    element.getBoundingClientRect()
    element.classList.add("animate-shake")
  }

  function toggleAllDay(next: boolean) {
    if (next === allDay) return
    if (next) {
      memory.current = rememberTimes(schedule)
      onChange(toAllDay(schedule))
    } else {
      onChange(toTimed(schedule, memory.current))
    }
  }

  const minutes = durationMinutes(schedule)
  const first = startOfDay(schedule.start)
  const last = lastDay(schedule)
  const span = { first, last }

  return (
    <FormRow icon={<IconClock aria-hidden className="size-5" />}>
      <div className="flex flex-col gap-2.5">
        <label
          htmlFor={switchId}
          className="flex min-h-11 cursor-pointer items-center justify-between gap-3 select-none pointer-fine:md:min-h-9"
        >
          <span className="text-sm">Dia inteiro</span>
          <Switch
            id={switchId}
            checked={allDay}
            onCheckedChange={toggleAllDay}
            {...SWIPE_IGNORE}
          />
        </label>

        <WhenRow
          label="Início"
          allDay={allDay}
          date={{
            value: first,
            onSelect: (day) => apply(setStartDay(schedule, day)),
          }}
          span={span}
          time={
            <TimeField
              label="Hora de início"
              value={schedule.start}
              onCommit={(value) => apply(setStartMinutes(schedule, value))}
            />
          }
        />

        <div
          ref={endRef}
          onAnimationEnd={(event) =>
            event.currentTarget.classList.remove("animate-shake")
          }
        >
          <WhenRow
            label="Fim"
            allDay={allDay}
            date={{
              value: last,
              onSelect: (day) => applyEnd(setEndDay(schedule, day)),
            }}
            span={span}
            time={
              <TimeField
                label="Hora de término"
                value={schedule.end}
                hintFrom={schedule.start}
                onCommit={(value) => applyEnd(setEndMinutes(schedule, value))}
              />
            }
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pl-12">
          <DurationChip text={formatDuration(minutes)} />
          {quickDurations ? (
            <div className="min-w-0 flex-1">
              <Collapse open={!allDay}>
                <QuickDurations
                  current={allDay ? -1 : minutes}
                  onPick={(value) => apply(setDuration(schedule, value))}
                />
              </Collapse>
            </div>
          ) : null}
        </div>
      </div>
    </FormRow>
  )
}
