import {
  addDays,
  formatDuration,
  formatTime,
  isSameDay,
  startOfDay,
} from "@/lib/calendar/dates"
import {
  lastDay,
  type Schedule,
} from "@/components/calendar/event-sheet/schedule"

const LOCALE = "pt-BR"

const shortDate = new Intl.DateTimeFormat(LOCALE, {
  weekday: "short",
  day: "numeric",
  month: "short",
})
const shortDateYear = new Intl.DateTimeFormat(LOCALE, {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
})
const longDate = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
})
const longDateYear = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
})

function withoutDot(text: string) {
  return text.replace(/\./g, "")
}

function sameYear(date: Date, now: Date) {
  return date.getFullYear() === now.getFullYear()
}

/** "qui, 3 dez", with the year only when it is not this one. */
export function formatDateButton(date: Date, now = new Date()): string {
  const format = sameYear(date, now) ? shortDate : shortDateYear
  return withoutDot(format.format(date))
}

function formatLong(date: Date, now: Date): string {
  return (sameYear(date, now) ? longDate : longDateYear).format(date)
}

/**
 * The read-only "when": "quinta-feira, 3 de dezembro · 14:00 – 15:30", or two
 * lines for an event that crosses days. Lines are returned separately so the
 * caller decides how to break them.
 */
export function describeWhen(
  schedule: Schedule,
  now = new Date()
): { primary: string; secondary: string | null } {
  const first = startOfDay(schedule.start)
  const last = lastDay(schedule)
  const singleDay = isSameDay(first, last)

  if (schedule.allDay) {
    if (singleDay) {
      return { primary: formatLong(first, now), secondary: "Dia inteiro" }
    }
    return {
      primary: `${formatLong(first, now)} – ${formatLong(last, now)}`,
      secondary: `Dia inteiro · ${formatDuration(
        Math.round((addDays(last, 1).getTime() - first.getTime()) / 60_000)
      )}`,
    }
  }

  if (singleDay) {
    return {
      primary: formatLong(first, now),
      secondary: `${formatTime(schedule.start)} – ${formatTime(schedule.end)}`,
    }
  }
  return {
    primary: `${formatLong(first, now)}, ${formatTime(schedule.start)}`,
    secondary: `até ${formatLong(last, now)}, ${formatTime(schedule.end)}`,
  }
}
