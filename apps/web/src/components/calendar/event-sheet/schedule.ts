import {
  addDays,
  addMinutes,
  atMinutes,
  differenceInMinutes,
  minutesOfDay,
  startOfDay,
} from "@/lib/calendar/dates"

/**
 * The "when" of an event while it is being edited. Same time convention as
 * `EventInput`: all-day events start at local midnight of the first day and
 * end at local midnight of the day AFTER the last one (exclusive), so the
 * form, the grid's ghost block and the API all speak one language. Only the
 * "Fim" date button converts, for display.
 */
export type Schedule = { start: Date; end: Date; allDay: boolean }

/** A change that was refused is clamped, and the field shakes. */
export type ScheduleChange = { schedule: Schedule; clamped: boolean }

/** The grid and the time list move in quarter hours. */
export const TIME_STEP_MINUTES = 15

const MS_PER_DAY = 86_400_000
const FALLBACK_START_MINUTES = 9 * 60
const FALLBACK_DURATION_MINUTES = 60

/** What a timed event looked like, to restore it after an all-day detour. */
export type TimeMemory = { startMinutes: number; durationMinutes: number }

export function rememberTimes(schedule: Schedule): TimeMemory {
  if (schedule.allDay) {
    return {
      startMinutes: FALLBACK_START_MINUTES,
      durationMinutes: FALLBACK_DURATION_MINUTES,
    }
  }
  return {
    startMinutes: minutesOfDay(schedule.start),
    durationMinutes: Math.max(
      TIME_STEP_MINUTES,
      Math.round(differenceInMinutes(schedule.end, schedule.start))
    ),
  }
}

/** The calendar day the event ends on, as the "Fim" button shows it. */
export function lastDay(schedule: Schedule): Date {
  return schedule.allDay ? addDays(schedule.end, -1) : startOfDay(schedule.end)
}

/** Whole days an all-day event spans (at least 1). */
function spanDays(schedule: Schedule): number {
  return Math.max(
    1,
    Math.round((schedule.end.getTime() - schedule.start.getTime()) / MS_PER_DAY)
  )
}

/** Minutes of real time, or whole days' worth of minutes when all-day. */
export function durationMinutes(schedule: Schedule): number {
  return schedule.allDay
    ? spanDays(schedule) * 24 * 60
    : Math.round(differenceInMinutes(schedule.end, schedule.start))
}

function unchanged(schedule: Schedule): ScheduleChange {
  return { schedule, clamped: false }
}

/** Moving the start carries the end along: the duration is what you chose. */
function moveStart(schedule: Schedule, start: Date): Schedule {
  if (schedule.allDay) {
    return { ...schedule, start, end: addDays(start, spanDays(schedule)) }
  }
  return {
    ...schedule,
    start,
    end: addMinutes(start, differenceInMinutes(schedule.end, schedule.start)),
  }
}

export function setStartDay(schedule: Schedule, day: Date): Schedule {
  const start = schedule.allDay
    ? startOfDay(day)
    : atMinutes(day, minutesOfDay(schedule.start))
  return moveStart(schedule, start)
}

export function setStartMinutes(schedule: Schedule, minutes: number) {
  return moveStart(schedule, atMinutes(schedule.start, minutes))
}

/** The earliest end the form accepts for this start. */
function minimumEnd(schedule: Schedule): Date {
  return schedule.allDay
    ? addDays(schedule.start, 1)
    : addMinutes(schedule.start, TIME_STEP_MINUTES)
}

/**
 * An end that is not after the start is prevented: it snaps to the shortest
 * event (a quarter hour, or one day) and reports `clamped` so the field can
 * shake. The end's own date is independent: events may cross days.
 */
function withEnd(schedule: Schedule, end: Date): ScheduleChange {
  if (end.getTime() <= schedule.start.getTime()) {
    return {
      schedule: { ...schedule, end: minimumEnd(schedule) },
      clamped: true,
    }
  }
  return { schedule: { ...schedule, end }, clamped: false }
}

export function setEndDay(schedule: Schedule, day: Date): ScheduleChange {
  return withEnd(
    schedule,
    schedule.allDay
      ? addDays(startOfDay(day), 1)
      : atMinutes(day, minutesOfDay(schedule.end))
  )
}

export function setEndMinutes(
  schedule: Schedule,
  minutes: number
): ScheduleChange {
  if (schedule.allDay) return unchanged(schedule)
  return withEnd(schedule, atMinutes(schedule.end, minutes))
}

export function setDuration(schedule: Schedule, minutes: number): Schedule {
  return { ...schedule, end: addMinutes(schedule.start, minutes) }
}

/** Timed to all-day: the days touched by the event, the last one included. */
export function toAllDay(schedule: Schedule): Schedule {
  if (schedule.allDay) return schedule
  const start = startOfDay(schedule.start)
  // An event ending exactly at midnight does not touch the next day.
  const last = startOfDay(addMinutes(schedule.end, -1))
  return { start, end: addDays(last, 1), allDay: true }
}

/** All-day to timed, with the times the event had before (or sensible ones). */
export function toTimed(
  schedule: Schedule,
  memory: TimeMemory | null
): Schedule {
  if (!schedule.allDay) return schedule
  const { startMinutes, durationMinutes: duration } = memory ?? {
    startMinutes: FALLBACK_START_MINUTES,
    durationMinutes: FALLBACK_DURATION_MINUTES,
  }
  const start = atMinutes(schedule.start, startMinutes)
  const multiDay = spanDays(schedule) > 1
  if (!multiDay) {
    return { start, end: addMinutes(start, duration), allDay: false }
  }
  // Several days: it ends on the last day, a duration later than it starts.
  const end = atMinutes(
    lastDay(schedule),
    minutesOfDay(addMinutes(start, duration))
  )
  return {
    start,
    end:
      end.getTime() > start.getTime()
        ? end
        : minimumEnd({ ...schedule, start, allDay: false }),
    allDay: false,
  }
}
