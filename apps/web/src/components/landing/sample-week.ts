import type { CalendarColor } from "api/calendar-shared"

import { at } from "@/components/demo-week"

/**
 * One sample week of a law office, drawn and edited by the landing page's
 * demos. Static on purpose: the page is for guests, so it never reads real
 * data, and whatever a visitor changes lives only in memory.
 */

export type CalendarId =
  | "geral"
  | "audiencias"
  | "prazos"
  | "clientes"
  | "equipe"

export type SampleCalendar = {
  id: CalendarId
  name: string
  color: CalendarColor
}

export const CALENDARS: readonly SampleCalendar[] = [
  { id: "geral", name: "Geral", color: "blue" },
  { id: "audiencias", name: "Audiências", color: "rose" },
  { id: "prazos", name: "Prazos", color: "amber" },
  { id: "clientes", name: "Clientes", color: "teal" },
  { id: "equipe", name: "Equipe", color: "lilac" },
]

export function calendarById(id: CalendarId): SampleCalendar {
  return CALENDARS.find((calendar) => calendar.id === id) ?? CALENDARS[0]
}

export type SampleEvent = {
  id: string
  title: string
  /** 0 = segunda … 4 = sexta. */
  day: number
  /** Minutes after midnight. */
  start: number
  minutes: number
  calendar: CalendarId
  /** A video call link is attached. */
  meeting?: boolean
  repeats?: boolean
  description?: string
}

/** The week of 7–11 Dec 2026; "today" is Tuesday 8, at 09:32. */
export const WEEK = {
  days: [
    { short: "seg", long: "segunda", date: 7 },
    { short: "ter", long: "terça", date: 8 },
    { short: "qua", long: "quarta", date: 9 },
    { short: "qui", long: "quinta", date: 10 },
    { short: "sex", long: "sexta", date: 11 },
  ],
  today: 1,
  now: at(9, 32),
  firstHour: 8,
  /** The grid ends at 18:00. */
  lastHour: 18,
} as const

/** The event the page follows until the visitor picks or creates another. */
export const STORY_ID = "conciliacao"

/** In reading order (day, then time): the entrance wave follows this order. */
export const EVENTS: readonly SampleEvent[] = [
  {
    id: "pauta",
    title: "Reunião de pauta",
    day: 0,
    start: at(9),
    minutes: 45,
    calendar: "equipe",
    repeats: true,
  },
  {
    id: STORY_ID,
    title: "Audiência de conciliação",
    day: 0,
    start: at(14),
    minutes: 90,
    calendar: "audiencias",
    meeting: true,
    description: "Processo 1008342-17.2026 — Souza x Banco Horizonte",
  },
  {
    id: "vertice",
    title: "Reunião com Grupo Vértice",
    day: 1,
    start: at(10),
    minutes: 60,
    calendar: "clientes",
    meeting: true,
  },
  {
    id: "alva",
    title: "Call com Construtora Alva",
    day: 1,
    start: at(13),
    minutes: 45,
    calendar: "clientes",
    meeting: true,
  },
  {
    id: "instrucao",
    title: "Audiência de instrução",
    day: 1,
    start: at(15),
    minutes: 120,
    calendar: "audiencias",
  },
  {
    id: "oliveira",
    title: "Atendimento: Família Oliveira",
    day: 2,
    start: at(9, 30),
    minutes: 60,
    calendar: "clientes",
  },
  {
    id: "almoco",
    title: "Almoço com a equipe",
    day: 2,
    start: at(12, 30),
    minutes: 60,
    calendar: "geral",
  },
  {
    id: "sustentacao",
    title: "Sustentação oral — TJSP",
    day: 2,
    start: at(16),
    minutes: 60,
    calendar: "audiencias",
  },
  {
    id: "cpc",
    title: "Treinamento: novo CPC",
    day: 3,
    start: at(8, 30),
    minutes: 90,
    calendar: "equipe",
  },
  {
    id: "lumen",
    title: "Assinatura de contrato — Lumen Tech",
    day: 3,
    start: at(14),
    minutes: 60,
    calendar: "clientes",
  },
  {
    id: "peticoes",
    title: "Revisão de petições",
    day: 4,
    start: at(10),
    minutes: 120,
    calendar: "geral",
  },
  {
    id: "julgamento",
    title: "Audiência de julgamento",
    day: 4,
    start: at(14, 30),
    minutes: 90,
    calendar: "audiencias",
  },
]

/** All-day items (deadlines). */
export const ALL_DAY: readonly {
  id: string
  title: string
  day: number
  calendar: CalendarId
}[] = [
  {
    id: "souza",
    title: "Prazo: contestação — Souza",
    day: 1,
    calendar: "prazos",
  },
  {
    id: "apelacao",
    title: "Prazo: recurso de apelação",
    day: 3,
    calendar: "prazos",
  },
]

/** "Segunda, 7 de dez." */
export function describeDay(day: number): string {
  const info = WEEK.days[day] ?? WEEK.days[0]
  return `${info.long.charAt(0).toUpperCase()}${info.long.slice(1)}, ${info.date} de dez.`
}

/**
 * Columns for overlapping events of one day, like the real grid: events that
 * overlap share the width, each in its own lane.
 */
export function layoutDay(
  events: readonly { id: string; start: number; minutes: number }[]
): Map<string, { lane: number; lanes: number }> {
  const sorted = events.toSorted(
    (a, b) => a.start - b.start || b.minutes - a.minutes
  )
  const result = new Map<string, { lane: number; lanes: number }>()
  let cluster: { id: string }[] = []
  let clusterEnd = -1
  let laneEnds: number[] = []

  const flush = () => {
    const lanes = laneEnds.length
    for (const event of cluster) {
      const placed = result.get(event.id)
      if (placed) placed.lanes = lanes
    }
    cluster = []
    laneEnds = []
  }

  for (const event of sorted) {
    if (event.start >= clusterEnd) flush()
    let lane = laneEnds.findIndex((end) => end <= event.start)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(0)
    }
    laneEnds[lane] = event.start + event.minutes
    result.set(event.id, { lane, lanes: 1 })
    cluster.push(event)
    clusterEnd = Math.max(clusterEnd, event.start + event.minutes)
  }
  flush()
  return result
}
