import { describe, expect, test } from "bun:test"

import { parseChange, reconnectDelay } from "@/lib/realtime/invalidation"

describe("parseChange", () => {
  test("keeps known topics and the origin", () => {
    expect(
      parseChange('{"topics":["events","nope"],"at":1,"origin":"abc"}')
    ).toEqual({ topics: ["events"], origin: "abc" })
    expect(parseChange('{"topics":["space"],"origin":null}')).toEqual({
      topics: ["space"],
      origin: null,
    })
  })

  test("survives garbage", () => {
    expect(parseChange("nope")).toEqual({ topics: [], origin: null })
    expect(parseChange("null")).toEqual({ topics: [], origin: null })
  })
})

describe("reconnectDelay", () => {
  test("backs off with jitter up to the cap", () => {
    expect(reconnectDelay(0, 0)).toBe(2500)
    expect(reconnectDelay(0, 1)).toBe(5000)
    expect(reconnectDelay(30, 1)).toBe(120_000)
  })
})
