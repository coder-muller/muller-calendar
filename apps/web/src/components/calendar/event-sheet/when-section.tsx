import { useId, useRef, useState, type ReactNode } from "react"
import { IconClock } from "@tabler/icons-react"

import { Switch } from "@workspace/ui/components/switch"
import { cn } from "@workspace/ui/lib/utils"

import { DateField } from "@/components/calendar/event-sheet/date-field"
import { FormRow } from "@/components/calendar/event-sheet/form-row"
import {
  durationMinutes,
  lastDay,
  rememberTimes,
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

const ROW =
  "flex min-h-11 items-center justify-between gap-3 px-3.5 pointer-fine:md:min-h-10"

/**
 * The time pill's column folds to nothing (width and opacity, 200ms) when the
 * event is all-day, taking its gap with it. Folded content is `inert`. The
 * column clips only while it moves or is folded, so the time list can open
 * beyond it the rest of the time.
 */
function TimeColumn({
  allDay,
  children,
}: {
  allDay: boolean
  children: ReactNode
}) {
  const [settledClosed, setSettledClosed] = useState(allDay)
  const clip = allDay || settledClosed

  return (
    <div
      inert={allDay}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget) setSettledClosed(allDay)
      }}
      data-all-day={allDay || undefined}
      className="grid shrink-0 grid-cols-[5.25rem] transition-[grid-template-columns,opacity] duration-200 ease-out-strong data-all-day:grid-cols-[0rem] data-all-day:opacity-0 motion-reduce:transition-none"
    >
      <div className={cn("min-w-0", clip && "overflow-hidden")}>
        <div className="pl-2">{children}</div>
      </div>
    </div>
  )
}

/** "Começa" / "Termina": the label, then the date and time pills. */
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
    <div role="group" aria-label={label} className={ROW}>
      <span aria-hidden className="shrink-0 text-sm">
        {label}
      </span>
      <div className="flex min-w-0 items-center justify-end">
        <DateField
          label={label}
          value={date.value}
          onSelect={date.onSelect}
          span={span}
        />
        <TimeColumn allDay={allDay}>{time}</TimeColumn>
      </div>
    </div>
  )
}

/** A hairline inset from the left, like an iOS grouped list. */
function Divider() {
  return <div aria-hidden className="ml-3.5 h-px bg-border" />
}

/**
 * Under the group: a quiet error on the left (end before start), and on the
 * right "Duração: 1 h", whose value fades in over the old one.
 */
function Footnote({ text, error }: { text: string; error?: string }) {
  return (
    <div className="mt-2 flex items-start justify-between gap-3 text-xs">
      <p role="alert" aria-live="assertive" className="text-destructive">
        {error ? (
          <span className="inline-block animate-message-in">{error}</span>
        ) : null}
      </p>
      <p
        aria-live="polite"
        className="ml-auto shrink-0 text-right text-muted-foreground"
      >
        Duração:{" "}
        <span
          key={text}
          className="inline-block animate-quiet-fade tabular-nums"
        >
          {text}
        </span>
      </p>
    </div>
  )
}

/**
 * The "when" of the form, as one grouped block: all-day switch, then start and
 * end (each a date and a time, independent so events cross days), with the
 * duration beneath. Controlled: the form owns the schedule.
 */
export function WhenSection({
  schedule,
  onChange,
  error,
}: {
  schedule: Schedule
  onChange: (schedule: Schedule) => void
  error?: string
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

  const first = startOfDay(schedule.start)
  const last = lastDay(schedule)
  const span = { first, last }

  return (
    <FormRow icon={<IconClock aria-hidden className="size-5" />}>
      <div>
        <div className="rounded-lg border bg-card">
          <label
            htmlFor={switchId}
            className={cn(ROW, "cursor-pointer select-none")}
          >
            <span className="text-sm">Dia inteiro</span>
            <Switch
              id={switchId}
              checked={allDay}
              onCheckedChange={toggleAllDay}
              {...SWIPE_IGNORE}
            />
          </label>

          <Divider />

          <WhenRow
            label="Começa"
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

          <Divider />

          <div
            ref={endRef}
            onAnimationEnd={(event) =>
              event.currentTarget.classList.remove("animate-shake")
            }
          >
            <WhenRow
              label="Termina"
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
        </div>

        <Footnote
          text={formatDuration(durationMinutes(schedule))}
          error={error}
        />
      </div>
    </FormRow>
  )
}
