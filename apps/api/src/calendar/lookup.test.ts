import { describe, expect, test } from "bun:test"

import { parseLookupIds } from "./lookup"

describe("parseLookupIds", () => {
  test("reads a row id, an occurrence key and a holiday id back from what the list sent", () => {
    expect(
      parseLookupIds(["abc", "s1~1893574800000", "br-2030-09-07-independencia"])
    ).toEqual([
      { kind: "event", id: "abc" },
      {
        kind: "occurrence",
        seriesId: "s1",
        originalStart: new Date(1893574800000),
      },
      {
        kind: "holiday",
        id: "br-2030-09-07-independencia",
        date: "2030-09-07",
      },
    ])
  })

  test("drops ids that cannot exist so they never reach a query as a bogus date", () => {
    expect(
      parseLookupIds([
        "",
        "s1~99999999999999999",
        "br-2030-02-31-x",
        "br-2030-13-01-x",
      ])
    ).toEqual([])
  })

  test("a repeated id is looked up once", () => {
    expect(parseLookupIds(["a", "a"])).toHaveLength(1)
  })
})
