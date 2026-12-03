import { describe, expect, test } from "bun:test"

import apple from "./__fixtures__/apple-br-holidays.json"
import google from "./__fixtures__/google-br-holidays.json"
import {
  brazilHolidays,
  brazilHolidaysBetween,
  DEFAULT_HOLIDAY_CATEGORIES,
  HOLIDAY_CATEGORIES,
  isHolidayCategory,
} from "./holidays"

type FeedEvent = { date: string; name: string; type: string }

const googleEvents = google.events as FeedEvent[]
const appleEvents = apple.events as FeedEvent[]

const dates = (list: { date: string }[]) =>
  [...new Set(list.map((h) => h.date))].toSorted()

describe("Google feed (2021-2031)", () => {
  for (let year = 2021; year <= 2031; year++) {
    const ours = brazilHolidays(year)
    const theirs = googleEvents.filter((e) => e.date.startsWith(`${year}-`))

    test(`${year}: same dates as Google`, () => {
      expect(dates(ours)).toEqual(dates(theirs))
    })

    test(`${year}: observances match`, () => {
      expect(dates(ours.filter((h) => h.category === "observance"))).toEqual(
        dates(theirs.filter((e) => e.type === "observance"))
      )
    })

    test(`${year}: holidays match national + optional`, () => {
      expect(dates(ours.filter((h) => h.category !== "observance"))).toEqual(
        dates(theirs.filter((e) => e.type === "holiday"))
      )
    })
  }
})

describe("Apple feed (2025-2030)", () => {
  test("every Apple date is in our output", () => {
    const missing = appleEvents.filter(
      (e) =>
        !brazilHolidays(Number(e.date.slice(0, 4))).some(
          (h) => h.date === e.date
        )
    )
    expect(missing).toEqual([])
  })
})

const find = (year: number, name: string) =>
  brazilHolidays(year).find((h) => h.name === name)

describe("rules", () => {
  test("Easter on known years", () => {
    expect(find(2008, "Páscoa")?.date).toBe("2008-03-23")
    expect(find(2011, "Páscoa")?.date).toBe("2011-04-24")
    expect(find(2024, "Páscoa")?.date).toBe("2024-03-31")
    expect(find(2026, "Páscoa")?.date).toBe("2026-04-05")
    expect(find(2038, "Páscoa")?.date).toBe("2038-04-25")
  })

  test("derived movable dates", () => {
    expect(find(2026, "Sexta-feira Santa")?.date).toBe("2026-04-03")
    expect(find(2026, "Carnaval (terça-feira)")?.date).toBe("2026-02-17")
    expect(find(2026, "Corpus Christi")?.date).toBe("2026-06-04")
    expect(find(2026, "Dia das Mães")?.date).toBe("2026-05-10")
    expect(find(2026, "Dia dos Pais")?.date).toBe("2026-08-09")
  })

  test("out of range years are empty", () => {
    expect(brazilHolidays(2285)).toEqual([])
    expect(brazilHolidays(1949)).toEqual([])
    expect(brazilHolidays(2026.5)).toEqual([])
  })

  test("Consciência Negra switches to national in 2024", () => {
    const name = "Dia Nacional de Zumbi e da Consciência Negra"
    expect(find(2023, name)?.category).toBe("observance")
    expect(find(2024, name)?.category).toBe("national")
  })

  test("Dia do Servidor follows the portaria override", () => {
    expect(find(2026, "Dia do Servidor Público")?.date).toBe("2026-10-30")
    expect(find(2027, "Dia do Servidor Público")?.date).toBe("2027-10-28")
  })

  test("eve descriptions follow the cutoff hour", () => {
    expect(find(2024, "Véspera de Natal")?.description).toBe(
      "Ponto facultativo a partir das 14h"
    )
    expect(find(2025, "Véspera de Natal")?.description).toBe(
      "Ponto facultativo a partir das 13h"
    )
  })

  test("sorted, unique and stable ids", () => {
    const list = brazilHolidays(2026)
    const ids = list.map((h) => h.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(brazilHolidays(2026).map((h) => h.id))
    expect(find(2026, "Páscoa")?.id).toBe("br-2026-04-05-pascoa")
    for (const id of ids)
      expect(id).toMatch(/^br-\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/)
    const sorted = list.toSorted((a, b) => a.date.localeCompare(b.date))
    expect(list.map((h) => h.date)).toEqual(sorted.map((h) => h.date))
  })
})

describe("brazilHolidaysBetween", () => {
  test("spans a year boundary", () => {
    const list = brazilHolidaysBetween("2026-12-20", "2027-01-05", [
      ...HOLIDAY_CATEGORIES,
    ])
    expect(list.map((h) => h.date)).toEqual([
      "2026-12-24",
      "2026-12-25",
      "2026-12-31",
      "2027-01-01",
    ])
  })

  test("filters by category", () => {
    const list = brazilHolidaysBetween("2026-12-20", "2027-01-05", ["national"])
    expect(list.map((h) => h.name)).toEqual(["Natal", "Ano-Novo"])
    expect(brazilHolidaysBetween("2026-12-20", "2027-01-05", [])).toEqual([])
  })

  test("end day is exclusive and first day inclusive", () => {
    expect(
      brazilHolidaysBetween("2026-12-25", "2026-12-26", ["national"])
    ).toHaveLength(1)
    expect(
      brazilHolidaysBetween("2026-12-24", "2026-12-25", ["national"])
    ).toHaveLength(0)
    expect(
      brazilHolidaysBetween("2026-12-26", "2026-12-25", ["national"])
    ).toEqual([])
  })

  test("matches the per-year generator", () => {
    const all = brazilHolidaysBetween("2026-01-01", "2027-01-01", [
      ...HOLIDAY_CATEGORIES,
    ])
    expect(all).toEqual(brazilHolidays(2026))
  })
})

describe("categories", () => {
  test("guard and defaults", () => {
    expect(isHolidayCategory("national")).toBe(true)
    expect(isHolidayCategory("nope")).toBe(false)
    expect(DEFAULT_HOLIDAY_CATEGORIES).toEqual(["national", "optional"])
  })

  test("source only uses UTC date methods", async () => {
    const source = await Bun.file(
      new URL("./holidays.ts", import.meta.url)
    ).text()
    expect(source).not.toMatch(/\.get(FullYear|Month|Date|Day|Hours)\(/)
  })
})
