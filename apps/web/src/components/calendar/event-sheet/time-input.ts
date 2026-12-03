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
 * Shapes what is typed into a 24h "HH:MM" field as it is typed: digits only,
 * a first digit of 3-9 is a single-digit hour ("9" is "09"), an hour above 23
 * or a first minute digit above 5 is dropped, and the colon only shows up
 * once a minute digit exists, so Backspace never fights a trailing ":".
 * A typed separator ends the hour: "1:30" is 01:30, not 13:0.
 */
export function maskTimeInput(raw: string): string {
  const separated = /^(\d{1,2})[^\d]+(.*)$/.exec(raw.trim())
  const source = separated
    ? `${separated[1]?.padStart(2, "0")}${separated[2]}`
    : raw
  const digits: number[] = []
  for (const char of source.replace(/\D/g, "")) {
    if (digits.length === 4) break
    const digit = Number(char)
    if (digits.length === 0 && digit > 2) digits.push(0)
    if (digits.length === 1 && digits[0] === 2 && digit > 3) continue
    if (digits.length === 2 && digit > 5) continue
    digits.push(digit)
  }
  const text = digits.join("")
  return text.length > 2 ? `${text.slice(0, 2)}:${text.slice(2)}` : text
}

/**
 * What people type into a time field, as minutes after midnight: "930",
 * "0930", "9:30", "9.30", "9h30", "21h", "21", "9". A lone minute digit is
 * the tens ("09:3" is 09:30), as the mask leaves it mid-typing. Anything else
 * is null and the field goes back to its last good value.
 */
export function parseTimeInput(raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, "")
  if (text === "") return null

  const separated = /^(\d{1,2})[:h.,](\d{1,2})?$/.exec(text)
  if (separated) {
    const minutes = (separated[2] ?? "0").padEnd(2, "0")
    return toMinutes(Number(separated[1]), Number(minutes))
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
