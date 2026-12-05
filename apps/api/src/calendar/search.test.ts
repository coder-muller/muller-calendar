import { describe, expect, test } from "bun:test"
import { PgDialect } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

import {
  escapeLike,
  matchCondition,
  pageResults,
  textMatches,
  type Ranked,
} from "./search"
import {
  FOLD_FROM,
  FOLD_TO,
  foldForSearch,
  SEARCH_TERMS_MAX,
  searchTerms,
} from "./shared"

describe("fold table", () => {
  test("maps every source to one base letter", () => {
    expect(Array.from(FOLD_FROM).length).toBe(Array.from(FOLD_TO).length)
  })

  test("has no duplicate source characters", () => {
    const chars = Array.from(FOLD_FROM)
    expect(new Set(chars).size).toBe(chars.length)
  })

  test("only lowercase sources (text is lowercased first)", () => {
    for (const char of Array.from(FOLD_FROM)) {
      expect(char.toLowerCase()).toBe(char)
    }
  })
})

describe("foldForSearch", () => {
  test("ignores case and accents", () => {
    expect(foldForSearch("Revisão")).toBe("revisao")
    expect(foldForSearch("AÇÃO")).toBe("acao")
    expect(foldForSearch("Łódź Žluťoučký")).toBe("lodz zlutoucky")
    expect(foldForSearch("Straße")).toBe("straße")
  })

  test("agrees with the table, char by char", () => {
    const to = Array.from(FOLD_TO)
    Array.from(FOLD_FROM).forEach((char, index) => {
      expect(foldForSearch(char)).toBe(to[index])
    })
  })
})

describe("searchTerms", () => {
  test("splits, folds and dedupes", () => {
    expect(searchTerms("  Revisão   revisao  AÇÃO ")).toEqual([
      "revisao",
      "acao",
    ])
  })

  test("nothing to look for gives no terms", () => {
    expect(searchTerms("")).toEqual([])
    expect(searchTerms("   \t ")).toEqual([])
  })

  test("keeps at most the term limit", () => {
    const words = Array.from({ length: 20 }, (_, i) => `w${i}`).join(" ")
    expect(searchTerms(words)).toEqual(
      Array.from({ length: SEARCH_TERMS_MAX }, (_, i) => `w${i}`)
    )
  })
})

describe("escapeLike", () => {
  test("makes wildcards and the escape literal", () => {
    expect(escapeLike("50%")).toBe("50\\%")
    expect(escapeLike("a_b")).toBe("a\\_b")
    expect(escapeLike("a\\b")).toBe("a\\\\b")
    expect(escapeLike("plain")).toBe("plain")
  })
})

describe("matchCondition", () => {
  const dialect = new PgDialect()
  const render = (terms: string[]) =>
    dialect.sqlToQuery(matchCondition(terms, [sql`a`, sql`b`]))

  test("binds terms as escaped parameters, never inline", () => {
    const { sql: text, params } = render(["50%", "a_b"])
    expect(text).not.toContain("50")
    expect(params).toContain("%50\\%%")
    expect(params).toContain("%a\\_b%")
    expect(text).toContain("escape '\\'")
  })

  test("ANDs terms and ORs fields", () => {
    const { sql: text } = render(["x", "y"])
    expect(text.match(/ and /g)?.length).toBe(1)
    expect(text.match(/ or /g)?.length).toBe(2)
  })

  test("no terms matches nothing", () => {
    expect(render([]).sql).toBe("false")
  })
})

describe("textMatches", () => {
  test("every term in some text, accents and case ignored", () => {
    expect(textMatches(["ferias", "natal"], "Natal", "FÉRIAS de verão")).toBe(
      true
    )
    expect(textMatches(["natal", "pascoa"], "Natal")).toBe(false)
    expect(textMatches([], "Natal")).toBe(false)
  })
})

const at = (start: number, id: string): Ranked<string> => ({
  start,
  id,
  item: id,
})

describe("pageResults", () => {
  test("upcoming ascending, then past descending, ties by id", () => {
    const { items, hasMore } = pageResults(
      [at(20, "b"), at(10, "z"), at(20, "a")],
      [at(1, "p1"), at(5, "q"), at(5, "p5")],
      50
    )
    expect(items).toEqual(["z", "a", "b", "p5", "q", "p1"])
    expect(hasMore).toBe(false)
  })

  test("cuts at the limit across buckets", () => {
    const upcoming = [at(10, "u1"), at(20, "u2")]
    const past = [at(1, "p1"), at(2, "p2")]
    expect(pageResults(upcoming, past, 3)).toEqual({
      items: ["u1", "u2", "p2"],
      hasMore: true,
    })
  })

  test("hasMore is exact at the boundary", () => {
    const upcoming = [at(10, "u1")]
    const past = [at(1, "p1")]
    expect(pageResults(upcoming, past, 2).hasMore).toBe(false)
    expect(pageResults(upcoming, past, 1).hasMore).toBe(true)
    expect(pageResults([], [], 1)).toEqual({ items: [], hasMore: false })
  })
})
