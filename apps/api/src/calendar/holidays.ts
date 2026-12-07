import type { CalendarColor } from "./shared"

// Pure and dependency-free: the web app imports this file too. All date math
// is done with UTC integers so the host timezone never matters.

export const HOLIDAY_CATEGORIES = [
  "national",
  "optional",
  "observance",
] as const
export type HolidayCategory = (typeof HOLIDAY_CATEGORIES)[number]

export const DEFAULT_HOLIDAY_CATEGORIES: readonly HolidayCategory[] = [
  "national",
  "optional",
]

export const HOLIDAY_CATEGORY_INFO: Record<
  HolidayCategory,
  { label: string; description: string }
> = {
  national: {
    label: "Feriados nacionais",
    description:
      "Os feriados de lei federal, como Tiradentes, Natal e a Sexta-feira Santa.",
  },
  optional: {
    label: "Pontos facultativos",
    description:
      "Carnaval, Quarta-feira de Cinzas, Corpus Christi, Dia do Servidor Público e as vésperas de Natal e Ano-Novo.",
  },
  observance: {
    label: "Datas comemorativas",
    description:
      "Páscoa, Dia das Mães, Dia dos Namorados, Dia dos Pais, Dia do Professor e os dias de Carnaval do fim de semana.",
  },
}

export const HOLIDAYS_CALENDAR_NAME = "Feriados no Brasil"
export const HOLIDAYS_CALENDAR_COLOR: CalendarColor = "green"

export type Holiday = {
  id: string
  /** YYYY-MM-DD */
  date: string
  name: string
  category: HolidayCategory
  description: string
}

export function isHolidayCategory(value: string): value is HolidayCategory {
  return (HOLIDAY_CATEGORIES as readonly string[]).includes(value)
}

const MIN_YEAR = 1950
const MAX_YEAR = 2200
const DAY_MS = 86_400_000

/** Lei 14.759/2023 made Consciência Negra a national holiday from 2024. */
const CONSCIENCIA_NEGRA_NATIONAL_FROM = 2024

/**
 * Dia do Servidor Público is 10-28 by default, but the yearly federal portaria
 * that sets the pontos facultativos can pick a different date for a given year
 * (e.g. 2026-10-30). Each entry is that per-year date, matched to Google's
 * feed; add a year when a new portaria is published.
 */
const SERVIDOR_OVERRIDES: Record<number, string> = { 2026: "10-30" }

const pad = (n: number, width = 2) => String(n).padStart(width, "0")

function formatUtc(ms: number): string {
  const d = new Date(ms)
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** Easter Sunday as UTC midnight (Anonymous Gregorian algorithm). */
function easterUtc(year: number): number {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return Date.UTC(year, month - 1, day)
}

/** Date (day of month) of the nth Sunday of a 1-based month. */
function nthSunday(year: number, month: number, n: number): number {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  return 1 + ((7 - firstWeekday) % 7) + (n - 1) * 7
}

function slug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

const DESCRIPTIONS: Record<HolidayCategory, string> = {
  national: "Feriado nacional",
  optional: "Ponto facultativo",
  observance: "Data comemorativa",
}

function make(
  date: string,
  name: string,
  category: HolidayCategory,
  description = DESCRIPTIONS[category]
): Holiday {
  return { id: `br-${date}-${slug(name)}`, date, name, category, description }
}

function compare(a: Holiday, b: Holiday): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
}

function computeBrazilHolidays(year: number): Holiday[] {
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) return []

  const fixed = (monthDay: string) => `${pad(year, 4)}-${monthDay}`
  const easter = easterUtc(year)
  const fromEaster = (offset: number) => formatUtc(easter + offset * DAY_MS)

  const eveCutoff = year >= 2025 ? "13h" : "14h"
  const list: Holiday[] = [
    make(fixed("01-01"), "Ano-Novo", "national"),
    make(fromEaster(-2), "Sexta-feira Santa", "national"),
    make(fixed("04-21"), "Tiradentes", "national"),
    make(fixed("05-01"), "Dia do Trabalho", "national"),
    make(fixed("09-07"), "Independência do Brasil", "national"),
    make(fixed("10-12"), "Nossa Senhora Aparecida", "national"),
    make(fixed("11-02"), "Finados", "national"),
    make(fixed("11-15"), "Proclamação da República", "national"),
    make(
      fixed("11-20"),
      "Dia Nacional de Zumbi e da Consciência Negra",
      year >= CONSCIENCIA_NEGRA_NATIONAL_FROM ? "national" : "observance"
    ),
    make(fixed("12-25"), "Natal", "national"),

    make(fromEaster(-48), "Carnaval (segunda-feira)", "optional"),
    make(fromEaster(-47), "Carnaval (terça-feira)", "optional"),
    make(
      fromEaster(-46),
      "Quarta-feira de Cinzas",
      "optional",
      "Ponto facultativo até as 14h"
    ),
    make(fromEaster(60), "Corpus Christi", "optional"),
    make(
      fixed(SERVIDOR_OVERRIDES[year] ?? "10-28"),
      "Dia do Servidor Público",
      "optional"
    ),
    make(
      fixed("12-24"),
      "Véspera de Natal",
      "optional",
      `Ponto facultativo a partir das ${eveCutoff}`
    ),
    make(
      fixed("12-31"),
      "Véspera de Ano-Novo",
      "optional",
      `Ponto facultativo a partir das ${eveCutoff}`
    ),

    make(fromEaster(-51), "Sexta-feira de Carnaval", "observance"),
    make(fromEaster(-50), "Sábado de Carnaval", "observance"),
    make(fromEaster(-49), "Domingo de Carnaval", "observance"),
    make(fromEaster(0), "Páscoa", "observance"),
    make(
      fixed(`05-${pad(nthSunday(year, 5, 2))}`),
      "Dia das Mães",
      "observance"
    ),
    make(fixed("06-12"), "Dia dos Namorados", "observance"),
    make(
      fixed(`08-${pad(nthSunday(year, 8, 2))}`),
      "Dia dos Pais",
      "observance"
    ),
    make(fixed("10-15"), "Dia do Professor", "observance"),
  ]

  return list.toSorted(compare)
}

/** Static data per year: computed once, never handed out for mutation. */
const holidaysByYear = new Map<number, readonly Holiday[]>()

function cachedHolidays(year: number): readonly Holiday[] {
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) return []
  let list = holidaysByYear.get(year)
  if (!list) {
    list = computeBrazilHolidays(year)
    holidaysByYear.set(year, list)
  }
  return list
}

export function brazilHolidays(year: number): Holiday[] {
  return [...cachedHolidays(year)]
}

function yearOf(day: string): number {
  return Number.parseInt(day.slice(0, 4), 10)
}

const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/

/**
 * Holidays with firstDay <= date < endDay (YYYY-MM-DD), only `categories`.
 * Returns [] unless both bounds are strictly formatted YYYY-MM-DD, since the
 * comparison is lexicographic on the raw strings.
 */
export function brazilHolidaysBetween(
  firstDay: string,
  endDay: string,
  categories: readonly HolidayCategory[]
): Holiday[] {
  if (!DAY_FORMAT.test(firstDay) || !DAY_FORMAT.test(endDay)) return []
  if (categories.length === 0 || firstDay >= endDay) return []
  const firstYear = yearOf(firstDay)
  const lastYear = yearOf(endDay)
  if (!Number.isInteger(firstYear) || !Number.isInteger(lastYear)) return []

  const out: Holiday[] = []
  for (
    let year = Math.max(firstYear, MIN_YEAR);
    year <= Math.min(lastYear, MAX_YEAR);
    year++
  ) {
    for (const holiday of cachedHolidays(year)) {
      if (
        holiday.date >= firstDay &&
        holiday.date < endDay &&
        categories.includes(holiday.category)
      ) {
        out.push(holiday)
      }
    }
  }
  return out
}
