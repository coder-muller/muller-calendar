/**
 * Micro-bench of the pure calendar layout with a dense, capped window
 * (~2000 events). Run: `bun apps/web/scripts/perf/layout-bench.ts`.
 */
import { layoutDay, layoutLanes } from "../../src/lib/calendar/layout"
import {
  layoutWeek,
  toMonthItem,
} from "../../src/components/calendar/views/month/month-items"
import type { Calendar, VisibleEvent } from "../../src/lib/calendar/types"

function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const rand = rng(42)
const base = new Date(2026, 5, 7) // a Sunday
const days42 = Array.from({ length: 42 }, (_, i) => new Date(2026, 5, 7 + i))
const days7 = days42.slice(0, 7)

const calendar: Calendar = {
  id: "cal",
  name: "c",
  color: "blue",
  visibility: "space",
  kind: "standard",
  isMine: true,
  hidden: false,
  canEdit: true,
  canDelete: true,
  access: "write",
}

function makeEvents(count: number, spanDays: number): VisibleEvent[] {
  const out: VisibleEvent[] = []
  for (let i = 0; i < count; i += 1) {
    const day = Math.floor(rand() * spanDays)
    const allDay = rand() < 0.05
    const multi = rand() < 0.03
    const start = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() + day,
      Math.floor(rand() * 23),
      Math.floor(rand() * 4) * 15
    )
    const end = allDay
      ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
      : multi
        ? new Date(start.getTime() + 3 * 86_400_000)
        : new Date(start.getTime() + (1 + Math.floor(rand() * 8)) * 15 * 60_000)
    const s = allDay
      ? new Date(start.getFullYear(), start.getMonth(), start.getDate())
      : start
    out.push({
      id: `ev${i}`,
      eventId: `ev${i}`,
      calendarId: calendar.id,
      title: `Event ${i}`,
      description: null,
      start: s,
      end,
      allDay,
      links: [],
      createdBy: null,
      canEdit: true,
      canDelete: true,
      series: null,
      calendar,
    })
  }
  return out
}

function time(label: string, fn: () => void, runs = 20) {
  fn()
  const t0 = performance.now()
  for (let i = 0; i < runs; i += 1) fn()
  console.log(
    `${label.padEnd(44)} ${((performance.now() - t0) / runs).toFixed(2)} ms`
  )
}

// Week view: 2000 events in 7 days (~285/day). Dense: 150/day -> ~1050.
for (const [name, count] of [
  ["week 2000 ev", 2000],
  ["week 1050 ev (150/day)", 1050],
] as const) {
  const events = makeEvents(count, 7)
  const timed = events.filter(
    (e) => !e.allDay && e.end.getTime() - e.start.getTime() < 86_400_000
  )
  const lanes = events.filter((e) => !timed.includes(e))
  time(`${name}: layoutDay x7`, () => {
    for (const d of days7)
      layoutDay(timed, d, { minMinutes: 20, narrow: false })
  })
  time(`${name}: layoutDay x7 narrow`, () => {
    for (const d of days7) layoutDay(timed, d, { minMinutes: 20, narrow: true })
  })
  time(`${name}: layoutLanes`, () => {
    layoutLanes(lanes, days7)
  })
}

// Month: 2000 events over 42 days.
const monthEvents = makeEvents(2000, 42)
const items = monthEvents.map(toMonthItem)
time("month toMonthItem x2000", () => {
  monthEvents.map(toMonthItem)
})
const weeks = Array.from({ length: 6 }, (_, w) =>
  days42.slice(w * 7, w * 7 + 7)
)
const perWeek = weeks.map((week) => {
  const from = week[0].getTime()
  const to = new Date(
    week[6].getFullYear(),
    week[6].getMonth(),
    week[6].getDate() + 1
  ).getTime()
  return items.filter(
    (i) =>
      i.start.getTime() < to &&
      (i.end.getTime() > from || i.start.getTime() >= from)
  )
})
time("month layoutWeek x6 (2000 ev)", () => {
  weeks.forEach((week, i) => layoutWeek(perWeek[i], week))
})
