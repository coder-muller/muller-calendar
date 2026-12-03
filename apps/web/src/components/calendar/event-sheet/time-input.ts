import { formatDuration } from "@/lib/calendar/dates"
import { TIME_STEP_MINUTES } from "@/components/calendar/event-sheet/schedule"

const MINUTES_PER_DAY = 24 * 60

function pad(value: number) {
  return String(value).padStart(2, "0")
}

/** 570 → "09:30". */
export function formatMinutes(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}

function toMinutes(hours: number, minutes: number): number | null {
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

/**
 * What people type into a time field, as minutes after midnight: "930",
 * "0930", "9:30", "9.30", "9h30", "21h", "21", "9". Anything else is null
 * and the field goes back to its last good value.
 */
export function parseTimeInput(raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, "")
  if (text === "") return null

  const separated = /^(\d{1,2})[:h.,](\d{2})?$/.exec(text)
  if (separated) {
    return toMinutes(Number(separated[1]), Number(separated[2] ?? 0))
  }

  const compact = /^(\d{1,2})(\d{2})$/.exec(text)
  if (compact && text.length >= 3) {
    return toMinutes(Number(compact[1]), Number(compact[2]))
  }

  if (/^\d{1,2}$/.test(text)) return toMinutes(Number(text), 0)
  return null
}

/** Every quarter hour of a day: the list the combobox offers. */
export function timeSteps(): number[] {
  const steps: number[] = []
  for (
    let minutes = 0;
    minutes < MINUTES_PER_DAY;
    minutes += TIME_STEP_MINUTES
  ) {
    steps.push(minutes)
  }
  return steps
}

/** "(1 h 30 min)": how long the event lasts if it ends at this option. */
export function durationHint(minutes: number): string {
  return `(${formatDuration(minutes)})`
}
