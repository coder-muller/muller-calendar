import { describe, expect, test } from "bun:test"

import { parseAuditSearch } from "./search"

describe("parseAuditSearch", () => {
  test("no search is no filter", () => {
    expect(parseAuditSearch({})).toEqual({})
  })

  test("keeps valid filters", () => {
    expect(
      parseAuditSearch({ risk: "high", domain: "member", actor: "u1" })
    ).toEqual({ risk: "high", domain: "member", actor: "u1" })
  })

  test("low risk is the same as none", () => {
    expect(parseAuditSearch({ risk: "low" })).toEqual({})
  })

  test("drops what it does not know, keeps the rest", () => {
    expect(
      parseAuditSearch({ risk: "extreme", domain: "event", actor: "" })
    ).toEqual({ domain: "event" })
    expect(parseAuditSearch({ domain: "nope", actor: 42 })).toEqual({
      actor: "42",
    })
    expect(parseAuditSearch({ risk: null, actor: ["a"] })).toEqual({})
  })
})
