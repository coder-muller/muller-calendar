import { formatDuration } from "@/lib/calendar/dates"

const WINDOW_MS = 12 * 60 * 60_000
const MINUTE_MS = 60_000

/**
 * "Começa em 15 min", "Agora · termina em 40 min", "Terminou há 2 h": only
 * within twelve hours of the event, and never for an all-day one (the day
 * itself says it). Minutes round toward "not yet": an event with seconds left
 * still reads as running.
 */
export function describeEventStatus(
  event: { allDay: boolean; start: Date; end: Date },
  now: Date
): string | null {
  if (event.allDay) return null
  const toStart = event.start.getTime() - now.getTime()
  const toEnd = event.end.getTime() - now.getTime()
  if (toStart > WINDOW_MS || toEnd < -WINDOW_MS) return null

  if (toStart > 0) {
    return `Começa em ${formatDuration(Math.ceil(toStart / MINUTE_MS))}`
  }
  if (toEnd > 0) {
    return `Agora · termina em ${formatDuration(Math.ceil(toEnd / MINUTE_MS))}`
  }
  const since = Math.floor(-toEnd / MINUTE_MS)
  return since < 1 ? "Terminou agora" : `Terminou há ${formatDuration(since)}`
}
