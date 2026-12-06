import type { CalendarColor } from "api/calendar-shared"

/**
 * One sample week of a law office, drawn by the landing page's app window.
 * Static on purpose: the page is for guests, so it never reads real data.
 */

export type SampleCalendar = { name: string; color: CalendarColor }

export const CALENDARS: readonly SampleCalendar[] = [
  { name: "Geral", color: "blue" },
  { name: "Audiências", color: "rose" },
  { name: "Prazos", color: "amber" },
  { name: "Clientes", color: "teal" },
  { name: "Equipe", color: "lilac" },
]

export type SampleEvent = {
  title: string
  /** 0 = segunda … 4 = sexta. */
  day: number
  /** Minutes after midnight. */
  start: number
  minutes: number
  color: CalendarColor
  /** A video call link is attached. */
  meeting?: boolean
  repeats?: boolean
}

const at = (hour: number, minute = 0) => hour * 60 + minute

/** The week of 7–11 Dec 2026; "today" is Tuesday 8, at 09:32. */
export const WEEK = {
  days: [
    { short: "seg", date: 7 },
    { short: "ter", date: 8 },
    { short: "qua", date: 9 },
    { short: "qui", date: 10 },
    { short: "sex", date: 11 },
  ],
  today: 1,
  now: at(9, 32),
  firstHour: 8,
} as const

/** In reading order (day, then time): the entrance wave follows this order. */
export const EVENTS: readonly SampleEvent[] = [
  {
    title: "Reunião de pauta",
    day: 0,
    start: at(9),
    minutes: 45,
    color: "lilac",
    repeats: true,
  },
  {
    title: "Audiência de conciliação",
    day: 0,
    start: at(14),
    minutes: 90,
    color: "rose",
  },
  {
    title: "Reunião com Grupo Vértice",
    day: 1,
    start: at(10),
    minutes: 60,
    color: "teal",
    meeting: true,
  },
  {
    title: "Call com Construtora Alva",
    day: 1,
    start: at(13),
    minutes: 45,
    color: "teal",
    meeting: true,
  },
  {
    title: "Audiência de instrução",
    day: 1,
    start: at(15),
    minutes: 120,
    color: "rose",
  },
  {
    title: "Atendimento: Família Oliveira",
    day: 2,
    start: at(9, 30),
    minutes: 60,
    color: "teal",
  },
  {
    title: "Almoço com a equipe",
    day: 2,
    start: at(12, 30),
    minutes: 60,
    color: "blue",
  },
  {
    title: "Sustentação oral — TJSP",
    day: 2,
    start: at(16),
    minutes: 60,
    color: "rose",
  },
  {
    title: "Treinamento: novo CPC",
    day: 3,
    start: at(8, 30),
    minutes: 90,
    color: "lilac",
  },
  {
    title: "Assinatura de contrato — Lumen Tech",
    day: 3,
    start: at(14),
    minutes: 60,
    color: "teal",
  },
  {
    title: "Revisão de petições",
    day: 4,
    start: at(10),
    minutes: 120,
    color: "blue",
  },
  {
    title: "Audiência de julgamento",
    day: 4,
    start: at(14, 30),
    minutes: 90,
    color: "rose",
  },
]

/** All-day items (deadlines). */
export const ALL_DAY: readonly {
  title: string
  day: number
  color: CalendarColor
}[] = [
  { title: "Prazo: contestação — Souza", day: 1, color: "amber" },
  { title: "Prazo: recurso de apelação", day: 3, color: "amber" },
]
